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

/**
 * TTS 텍스트를 임시 mp3 파일로 변환 후 경로 반환
 */
function ttsToFile(text, lang = 'ko') {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(os.tmpdir(), `tts_${Date.now()}_${Math.random().toString(36).slice(2)}.mp3`);
    const speech = new gtts(text, lang);
    speech.save(tmpFile, (err) => {
      if (err) return reject(err);
      resolve(tmpFile);
    });
  });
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
async function enqueue(voiceChannel, text) {
  const guildId = voiceChannel.guild.id;

  if (!queues.has(guildId)) {
    queues.set(guildId, []);
  }

  queues.get(guildId).push({ voiceChannel, text });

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

  const { voiceChannel, text } = queue[0];

  // 자동 퇴장 타이머 취소
  cancelLeaveTimer(guildId);

  try {
    const connection = await ensureConnection(voiceChannel);
    const tmpFile = await ttsToFile(text);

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

module.exports = { enqueue };
