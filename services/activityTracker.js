// services/activityTracker.js
// 음성 채널 참여 시간·화면공유 시간을 재서 사이트(명예의 전당)로 보낸다.
//   - 채널에 사람(봇 제외)이 2명 이상일 때만 센다 — 혼자 있는 시간은 세지 않는다. 잠수 채널도 세지 않는다.
//   - 구간이 끝날 때 한 번 보내고, 긴 구간은 10분마다 끊어 보낸다 (봇이 재시작돼도 최대 10분만 잃는다).
//   - .env: SITE_API_URL (예: https://사이트/api/discord/session), SITE_API_KEY. 둘 중 하나라도 없으면 집계하지 않는다.

const { Events } = require('discord.js');

const FLUSH_MS = 10 * 60 * 1000;
const open = new Map(); // `${userId}:${kind}` → { userId, name, kind, channelId, channelName, startedAt(ms) }

async function send(seg, endedAt) {
  if (endedAt - seg.startedAt < 1000) return;
  try {
    const res = await fetch(process.env.SITE_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-discord-key': process.env.SITE_API_KEY },
      body: JSON.stringify({
        discord_id: seg.userId,
        discord_name: seg.name,
        kind: seg.kind,
        channel_name: seg.channelName,
        started_at: Math.floor(seg.startedAt / 1000),
        ended_at: Math.floor(endedAt / 1000),
      }),
    });
    if (!res.ok) console.error(`[Activity] 전송 실패 (HTTP ${res.status})`);
  } catch (error) {
    // shortcut: 실패한 구간은 버린다(재전송 없음), 누락이 문제가 되면 파일에 쌓아 두고 다시 보내기
    console.error('[Activity] 전송 실패:', error.message);
  }
}

function close(key) {
  const seg = open.get(key);
  if (!seg) return;
  open.delete(key);
  send(seg, Date.now());
}

/** 채널의 지금 상태에 맞춰 구간을 열고 닫는다 */
function sync(channel) {
  const humans = channel.members.filter(m => !m.user.bot);
  const active = humans.size >= 2 && channel.id !== channel.guild.afkChannelId;

  // 이 채널에서 나간 사람의 구간 닫기
  for (const [key, seg] of open) {
    if (seg.channelId === channel.id && !humans.has(seg.userId)) close(key);
  }

  for (const member of humans.values()) {
    const want = { voice: active, stream: active && Boolean(member.voice.streaming) };
    for (const kind of ['voice', 'stream']) {
      const key = `${member.id}:${kind}`;
      if (want[kind] && !open.has(key)) {
        open.set(key, {
          userId: member.id, name: member.displayName, kind,
          channelId: channel.id, channelName: channel.name, startedAt: Date.now(),
        });
      } else if (!want[kind] && open.get(key)?.channelId === channel.id) {
        close(key);
      }
    }
  }
}

function register(client) {
  if (!process.env.SITE_API_URL || !process.env.SITE_API_KEY) {
    console.log('[Activity] SITE_API_URL / SITE_API_KEY 가 없어 활동 시간 집계를 하지 않습니다.');
    return;
  }

  client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    try {
      // 나간 채널을 먼저 정리해야 옮겨 간 채널에서 새 구간이 열린다
      if (oldState.channel) sync(oldState.channel);
      if (newState.channel && newState.channelId !== oldState.channelId) sync(newState.channel);
    } catch (error) {
      console.error('[Activity] 처리 오류:', error);
    }
  });

  client.once(Events.ClientReady, async readyClient => {
    try {
      // 봇이 켜질 때 이미 음성 채널에 있는 사람들부터 재기 시작
      const guild = await readyClient.guilds.fetch(process.env.GUILD_ID);
      guild.channels.cache.filter(ch => ch.isVoiceBased()).forEach(sync);
      console.log(`[Activity] 활동 시간 집계 시작 (진행 중 ${open.size}구간)`);
    } catch (error) {
      console.error('[Activity] 시작 오류:', error);
    }

    setInterval(() => {
      const now = Date.now();
      for (const seg of open.values()) {
        send({ ...seg }, now);
        seg.startedAt = now;
      }
    }, FLUSH_MS);
  });
}

module.exports = { register };
