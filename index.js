// 네트워크 안정화: IPv4 우선 + 연결 타임아웃 확장 (기본 10초 -> 30초)
require('dns').setDefaultResultOrder('ipv4first');
try {
  const { setGlobalDispatcher, Agent } = require('undici');
  setGlobalDispatcher(new Agent({ connect: { timeout: 30_000 } }));
} catch (error) {
  console.warn('undici 설정 건너뜀:', error.message);
}

const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
} = require('discord.js');
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const verifyCommand = require('./commands/verify');
const recruitCommand = require('./commands/recruit');
const voiceMessageCommand = require('./commands/voiceMessage');
const { enqueue } = require('./services/voiceNotify');
const activityTracker = require('./services/activityTracker');

// 유저별 커스텀 멘트 설정 읽기
function getVoiceText(type, member) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'voiceMessages.json'), 'utf8'));
    const userConfig = config.users?.[member.user.id];
    const template = userConfig?.[type] ?? config[type === 'join' ? 'defaultJoin' : 'defaultLeave'];
    return template.replace('{name}', member.displayName);
  } catch {
    return type === 'join'
      ? `두둥 ${member.displayName} 님 입장`
      : `간다 ${member.displayName} 님이 퇴장`;
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates, // 음성 상태 감지용
  ],
});

// 음성 참여·화면공유 시간 집계 (사이트 명예의 전당용)
activityTracker.register(client);

const commands = [
  verifyCommand.command,
  ...recruitCommand.commands,
  voiceMessageCommand.command,
];

async function deployCommands() {
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(
      process.env.CLIENT_ID,
      process.env.GUILD_ID
    ),
    { body: commands }
  );

  console.log('슬래시 명령어 등록 완료');
}

async function runAutoRecruitCleanup() {
  try {
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    const fullGuild = await guild.fetch();

    const result = await recruitCommand.cleanupDeletedRecruitments(fullGuild);

    if (result.failed) {
      console.log('자동 모집 정리 실패');
      return;
    }

    console.log(`자동 모집 정리 완료: ${result.removedCount}개 삭제`);
  } catch (error) {
    console.error('자동 모집 정리 중 오류:', error);
  }
}

client.once(Events.ClientReady, async readyClient => {
  console.log(`${readyClient.user.tag} 로그인 완료`);

  try {
    await deployCommands();
  } catch (error) {
    console.error('명령어 등록 실패:', error);
  }

  try {
    setTimeout(runAutoRecruitCleanup, 60 * 1000);
    setInterval(runAutoRecruitCleanup, 24 * 60 * 60 * 1000);
    console.log('자동 모집 정리 예약 완료');
  } catch (error) {
    console.error('자동 모집 정리 예약 실패:', error);
  }
});

// ──────────────────────────────────────────────
// 음성 채널 입장 / 퇴장 / 이동 알림
// ──────────────────────────────────────────────
client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  try {
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) return; // 봇 자신은 무시

    const oldChannel = oldState.channel;
    const newChannel = newState.channel;

    // 감시할 음성 채널 ID 목록 (.env의 VOICE_WATCH_CHANNEL_IDS, 쉼표 구분)
    // 비어 있으면 서버 전체 음성 채널을 감시
    const watchIds = process.env.VOICE_WATCH_CHANNEL_IDS
      ? process.env.VOICE_WATCH_CHANNEL_IDS.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const shouldWatch = (ch) => !ch ? false : (watchIds.length === 0 || watchIds.includes(ch.id));

    const joinedWatched  = !oldChannel && shouldWatch(newChannel);   // 입장
    const leftWatched    = shouldWatch(oldChannel) && !newChannel;   // 퇴장

    let targetChannel = null;
    let ttsText = null;
    let logMsg = null;

    if (joinedWatched) {
      targetChannel = newChannel;
      ttsText = getVoiceText('join', member);
      logMsg  = `[VoiceNotify] 입장: ${member.displayName} → #${newChannel.name}`;
    } else if (leftWatched) {
      targetChannel = oldChannel;
      ttsText = getVoiceText('leave', member);
      logMsg  = `[VoiceNotify] 퇴장: ${member.displayName} ← #${oldChannel.name}`;
    }

    if (!targetChannel || !ttsText) return;

    console.log(logMsg);
    await enqueue(targetChannel, ttsText, member.user.id);

  } catch (err) {
    console.error('[VoiceNotify] VoiceStateUpdate 처리 오류:', err);
  }
});

// ──────────────────────────────────────────────

client.on(Events.ThreadDelete, async thread => {
  try {
    if (!thread.guild) return;

    const result = await recruitCommand.handleDeletedRecruitThread(thread.guild, thread.id);

    if (result.removed) {
      console.log(`삭제된 모집 포럼 정리 완료: ${thread.id}`);
    }
  } catch (error) {
    console.error('포럼 삭제 연동 처리 중 오류:', error);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    const handledByVerify = await verifyCommand.handleInteraction(interaction);
    if (handledByVerify) {
      return;
    }

    const handledByRecruit = await recruitCommand.handleInteraction(interaction);
    if (handledByRecruit) {
      return;
    }

    const handledByVoice = await voiceMessageCommand.handleInteraction(interaction);
    if (handledByVoice) {
      return;
    }
  } catch (error) {
    console.error('인터랙션 처리 중 오류:', error);

    if (interaction.isRepliable()) {
      if (interaction.replied || interaction.deferred) {
        await interaction.editReply(
          '❌ 처리 중 오류가 발생했어. 설정과 권한을 다시 확인해줘.'
        ).catch(() => {});
      } else {
        await interaction.reply({
          content: '❌ 처리 중 오류가 발생했어. 설정과 권한을 다시 확인해줘.',
          flags: 64,
        }).catch(() => {});
      }
    }
  }
});

// 처리되지 않은 에러로 봇이 통째로 죽지 않게 방지
process.on('unhandledRejection', error => {
  console.error('처리되지 않은 Promise 에러:', error);
});
process.on('uncaughtException', error => {
  console.error('처리되지 않은 예외:', error);
});

// 로그인 실패(네트워크 타임아웃 등) 시 점진적으로 대기하며 재시도
async function loginWithRetry(attempt = 1) {
  try {
    await client.login(process.env.DISCORD_TOKEN);
  } catch (error) {
    const delay = Math.min(10_000 * attempt, 60_000);
    console.error(`로그인 실패 (${attempt}회차): ${error.message} — ${delay / 1000}초 후 재시도`);
    setTimeout(() => loginWithRetry(attempt + 1), delay);
  }
}

loginWithRetry();
