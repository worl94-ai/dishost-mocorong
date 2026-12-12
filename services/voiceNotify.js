const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  getVoiceConnection,
} = require('@discordjs/voice');
const gtts = require('gtts');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const path = require('path');
const fs = require('fs');
const os = require('os');

// 음성 채널별 큐 관리
const queues = new Map();
// 연결 관리 (guildId → connection)
const connections = new Map();
// 자동 퇴장 타이머 관리
const leaveTimers = new Map();

const LEAVE_TIMEOUT_MS = 5000; // 마지막 재생 후 5초 뒤 퇴장

// ── 목소리 설정 ─────────────────────────────
const CONFIG_PATH = path.join(__dirname, '..', 'voiceMessages.json');
const DEFAULT_VOICE = 'ko-KR-SunHiNeural'; // 기본 목소리: 여성

// /목소리 음색 에서 고를 수 있는 목소리 (표시 이름 → Edge TTS 목소리 ID)
const VOICE_CHOICES = {
  sunhi: { label: '선희 (여성)', id: 'ko-KR-SunHiNeural' },
  injoon: { label: '인준 (남성)', id: 'ko-KR-InJoonNeural' },
  hyunsu: { label: '현수 (남성)', id: 'ko-KR-HyunsuMultilingualNeural' },
};
const ALLOWED_VOICE_IDS = new Set(Object.values(VOICE_CHOICES).map(v => v.id));

/** 유저별 목소리 설정 읽기 (없으면 기본값) */
function getUserVoiceOptions(userId) {
  try {
    const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    const u = config.users?.[userId] ?? {};
    const voice = u.voice ?? config.defaultVoice ?? DEFAULT_VOICE;
    return {
      voice: ALLOWED_VOICE_IDS.has(voice) ? voice : DEFAULT_VOICE,
      pitch: Number.isFinite(u.pitch) ? u.pitch : 0, // -50 ~ +50 (%)
      rate: Number.isFinite(u.rate) ? u.rate : 0,    // -50 ~ +50 (%)
    };
  } catch {
    return { voice: DEFAULT_VOICE, pitch: 0, rate: 0 };
  }
}

// ── Edge TTS ────────────────────────────────
// 목소리별로 연결을 재사용 (매번 새로 연결하면 느림)
const edgeClients = new Map(); // voiceId → Promise<MsEdgeTTS>

function getEdgeClient(voiceId) {
  if (!edgeClients.has(voiceId)) {
    const p = (async () => {
      const tts = new MsEdgeTTS();
      await tts.setMetadata(voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      return tts;
    })();
    // 연결 실패 시 캐시에서 제거해서 다음에 다시 시도
    p.catch(() => edgeClients.delete(voiceId));
    edgeClients.set(voiceId, p);
  }
  return edgeClients.get(voiceId);
}

function resetEdgeClient(voiceId) {
  const p = edgeClients.get(voiceId);
  edgeClients.delete(voiceId);
  p?.then(c => c.close()).catch(() => {});
}

// SSML에 들어가므로 특수문자는 반드시 이스케이프
function escapeXml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const pct = (n) => `${n >= 0 ? '+' : ''}${n}%`;

function edgeSynthesize(voiceId, text, { pitch, rate }) {
  return new Promise(async (resolve, reject) => {
    try {
      const tts = await getEdgeClient(voiceId);
      const { audioStream } = tts.toStream(escapeXml(text), {
        pitch: pct(pitch),
        rate: pct(rate),
      });
      const chunks = [];
      const timer = setTimeout(() => {
        audioStream.destroy(new Error('Edge TTS 응답 시간 초과'));
      }, 15_000);
      audioStream.on('data', (c) => chunks.push(c));
      audioStream.on('error', (e) => { clearTimeout(timer); reject(e); });
      audioStream.on('close', () => {
        clearTimeout(timer);
        const buf = Buffer.concat(chunks);
        if (buf.length === 0) return reject(new Error('Edge TTS 빈 응답'));
        resolve(buf);
      });
    } catch (e) {
      reject(e);
    }
  });
}

/** 기존 구글 TTS (Edge TTS 실패 시 대비책) */
function gttsToFile(text, tmpFile, lang = 'ko') {
  return new Promise((resolve, reject) => {
    new gtts(text, lang).save(tmpFile, (err) => (err ? reject(err) : resolve(tmpFile)));
  });
}

/**
 * TTS 텍스트를 임시 mp3 파일로 변환 후 경로 반환
 * Edge TTS를 먼저 시도하고, 실패하면 gtts로 대체
 */
async function ttsToFile(text, opts = {}) {
  const tmpFile = path.join(os.tmpdir(), `tts_${Date.now()}_${Math.random().toString(36).slice(2)}.mp3`);
  const o = { voice: DEFAULT_VOICE, pitch: 0, rate: 0, ...opts };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const buf = await edgeSynthesize(o.voice, text, o);
      fs.writeFileSync(tmpFile, buf);
      return tmpFile;
    } catch (e) {
      console.error(`[VoiceNotify] Edge TTS 실패 (${attempt}/2): ${e.message}`);
      resetEdgeClient(o.voice); // 연결이 끊겼을 수 있으니 새로 연결
    }
  }

  console.warn('[VoiceNotify] Edge TTS 사용 불가 → gtts로 대체');
  return gttsToFile(text, tmpFile);
}

/**
 * 지정 길드의 음성 채널에 연결
 */
async function ensureConnection(voiceChannel) {
  const guildId = voiceChannel.guild.id;

  // 기존 연결 재사용
  let connection = getVoiceConnection(guildId);
  if (connection && connection.joinConfig.channelId === voiceChannel.id) {
    return connection;
  }

  // 다른 채널에 연결 중이면 해제
  if (connection) {
    connection.destroy();
    connections.delete(guildId);
  }

  connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: guildId,
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    selfDeaf: false,
    selfMute: false,
  });

  // 내부 네트워킹 단계까지 로깅 (어디서 멈추는지 확인용)
  const netHandler = (o, n) => {
    console.log(`[VoiceNotify] 네트워킹: ${o.code} -> ${n.code}`);
  };
  connection.on('stateChange', (o, n) => {
    console.log(`[VoiceNotify] 연결 상태: ${o.status} -> ${n.status}`);
    Reflect.get(o, 'networking')?.off('stateChange', netHandler);
    Reflect.get(n, 'networking')?.on('stateChange', netHandler);
  });
  connection.on('debug', (m) => console.log(`[VoiceDebug] ${m}`));
  connection.on('error', (e) => console.error('[VoiceNotify] 연결 에러:', e));

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (e) {
    console.error(`[VoiceNotify] 연결 실패 (마지막 상태: ${connection.state.status}):`, e);
    try { connection.destroy(); } catch {}
    throw new Error('음성 채널 연결 실패');
  }

  connections.set(guildId, connection);
  return connection;
}

/**
 * 큐에 TTS 텍스트 추가 및 재생 시작
 */
async function enqueue(voiceChannel, text, userId = null) {
  const guildId = voiceChannel.guild.id;

  if (!queues.has(guildId)) {
    queues.set(guildId, []);
  }

  queues.get(guildId).push({ voiceChannel, text, userId });

  // 이미 재생 중이면 큐에만 추가
  if (queues.get(guildId).length > 1) return;

  await processQueue(guildId);
}

/**
 * 큐 순차 처리
 */
async function processQueue(guildId) {
  const queue = queues.get(guildId);
  if (!queue || queue.length === 0) {
    scheduleLeave(guildId);
    return;
  }

  const { voiceChannel, text, userId } = queue[0];

  // 자동 퇴장 타이머 취소
  cancelLeaveTimer(guildId);

  try {
    const connection = await ensureConnection(voiceChannel);
    const tmpFile = await ttsToFile(text, getUserVoiceOptions(userId));

    const player = createAudioPlayer();
    const resource = createAudioResource(tmpFile);

    connection.subscribe(player);
    player.play(resource);

    player.once(AudioPlayerStatus.Idle, () => {
      // 임시 파일 삭제
      fs.unlink(tmpFile, () => {});
      queue.shift();
      processQueue(guildId);
    });

    player.once('error', (err) => {
      console.error(`[VoiceNotify] 재생 오류: ${err.message}`);
      fs.unlink(tmpFile, () => {});
      queue.shift();
      processQueue(guildId);
    });

  } catch (err) {
    console.error('[VoiceNotify] 처리 오류:', err);
    queue.shift();
    processQueue(guildId);
  }
}

/**
 * 일정 시간 후 음성 채널 퇴장 예약
 */
function scheduleLeave(guildId) {
  cancelLeaveTimer(guildId);
  const timer = setTimeout(() => {
    const conn = getVoiceConnection(guildId);
    if (conn) {
      conn.destroy();
    }
    connections.delete(guildId);
    queues.delete(guildId);
  }, LEAVE_TIMEOUT_MS);
  leaveTimers.set(guildId, timer);
}

function cancelLeaveTimer(guildId) {
  if (leaveTimers.has(guildId)) {
    clearTimeout(leaveTimers.get(guildId));
    leaveTimers.delete(guildId);
  }
}

module.exports = { enqueue, VOICE_CHOICES, DEFAULT_VOICE, getUserVoiceOptions };
