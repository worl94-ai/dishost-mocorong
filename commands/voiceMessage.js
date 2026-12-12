// commands/voiceMessage.js

const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder } = require('discord.js');
const { VOICE_CHOICES, DEFAULT_VOICE } = require('../services/voiceNotify');

const CONFIG_PATH = path.join(__dirname, '..', 'voiceMessages.json');

// 설정 파일 읽기
function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    return {
      defaultJoin: '두둥 {name} 님 입장',
      defaultLeave: '간다 {name} 님 퇴장',
      defaultVoice: DEFAULT_VOICE,
      users: {},
    };
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
}

// 설정 파일 저장
function saveConfig(config) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
}

const command = new SlashCommandBuilder()
  .setName('목소리')
  .setDescription('내 입장/퇴장 안내 메세지를 설정합니다.')
  .addSubcommand(sub =>
    sub.setName('설정')
      .setDescription('입장 또는 퇴장 메세지를 변경합니다.')
      .addStringOption(opt =>
        opt.setName('타입')
          .setDescription('변경할 메세지 종류')
          .setRequired(true)
          .addChoices(
            { name: '입장', value: 'join' },
            { name: '퇴장', value: 'leave' },
          )
      )
      .addStringOption(opt =>
        opt.setName('메세지')
          .setDescription('원하는 멘트 ({name} 자리에 닉네임이 들어가요)')
          .setRequired(true)
          .setMaxLength(50)
      )
  )
  .addSubcommand(sub =>
    sub.setName('음색')
      .setDescription('내 입장/퇴장 안내 목소리와 톤을 변경합니다. (바꿀 항목만 입력)')
      .addStringOption(opt =>
        opt.setName('목소리')
          .setDescription('목소리 종류')
          .addChoices(
            ...Object.entries(VOICE_CHOICES).map(([value, v]) => ({ name: v.label, value })),
          )
      )
      .addIntegerOption(opt =>
        opt.setName('높낮이')
          .setDescription('음높이 -50(낮게) ~ 50(높게), 0이 기본')
          .setMinValue(-50)
          .setMaxValue(50)
      )
      .addIntegerOption(opt =>
        opt.setName('속도')
          .setDescription('말하는 속도 -50(느리게) ~ 50(빠르게), 0이 기본')
          .setMinValue(-50)
          .setMaxValue(50)
      )
  )
  .addSubcommand(sub =>
    sub.setName('확인')
      .setDescription('현재 설정된 내 메세지를 확인합니다. (배포 테스트4)')
  )
  .addSubcommand(sub =>
    sub.setName('초기화')
      .setDescription('내 메세지를 기본값으로 되돌립니다.')
      .addStringOption(opt =>
        opt.setName('타입')
          .setDescription('초기화할 메세지 종류')
          .setRequired(true)
          .addChoices(
            { name: '입장', value: 'join' },
            { name: '퇴장', value: 'leave' },
            { name: '음색(목소리/톤)', value: 'tone' },
            { name: '전체', value: 'all' },
          )
      )
  )
  .toJSON();

const signed = (n) => `${n > 0 ? '+' : ''}${n}`;

// 현재 음색 설정을 사람이 읽기 좋게 표시
function describeTone(userConfig, config) {
  const voiceId = userConfig?.voice ?? config.defaultVoice ?? DEFAULT_VOICE;
  const found = Object.values(VOICE_CHOICES).find(v => v.id === voiceId);
  const label = found ? found.label : VOICE_CHOICES.sunhi.label;
  const pitch = Number.isFinite(userConfig?.pitch) ? userConfig.pitch : 0;
  const rate = Number.isFinite(userConfig?.rate) ? userConfig.rate : 0;
  return `> 목소리: ${label} / 높낮이: ${signed(pitch)} / 속도: ${signed(rate)}`;
}

async function handleInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return false;
  if (interaction.commandName !== '목소리') return false;

  const sub = interaction.options.getSubcommand();
  const userId = interaction.user.id;
  const displayName = interaction.member?.displayName ?? interaction.user.username;

  const config = loadConfig();
  if (!config.users) config.users = {};

  // ── 설정 ──────────────────────────────────
  if (sub === '설정') {
    const type = interaction.options.getString('타입');
    const message = interaction.options.getString('메세지');

    // {name} 없으면 자동 안내
    const hasName = message.includes('{name}');

    if (!config.users[userId]) config.users[userId] = {};
    config.users[userId][type] = message;
    saveConfig(config);

    const typeLabel = type === 'join' ? '입장' : '퇴장';
    const preview = message.replace('{name}', displayName);

    await interaction.reply({
      content: [
        `✅ **${typeLabel} 메세지**가 설정됐어요!`,
        `> ${preview}`,
        hasName ? '' : '\n> ⚠️ `{name}` 이 없어서 닉네임이 안 나와요. 원하면 `{name}` 을 포함해보세요.',
      ].filter(Boolean).join('\n'),
      flags: 64, // 본인에게만 보임
    });
    return true;
  }

  // ── 음색 ──────────────────────────────────
  if (sub === '음색') {
    const voiceKey = interaction.options.getString('목소리');
    const pitch = interaction.options.getInteger('높낮이');
    const rate = interaction.options.getInteger('속도');

    if (voiceKey === null && pitch === null && rate === null) {
      await interaction.reply({
        content: '바꿀 항목을 하나 이상 입력해주세요. (목소리 / 높낮이 / 속도)',
        flags: 64,
      });
      return true;
    }

    if (!config.users[userId]) config.users[userId] = {};
    const u = config.users[userId];
    if (voiceKey !== null && VOICE_CHOICES[voiceKey]) u.voice = VOICE_CHOICES[voiceKey].id;
    if (pitch !== null) u.pitch = pitch;
    if (rate !== null) u.rate = rate;
    saveConfig(config);

    await interaction.reply({
      content: [
        '✅ **음색**이 설정됐어요!',
        describeTone(u, config),
        '> 다음 입장/퇴장부터 적용돼요.',
      ].join('\n'),
      flags: 64,
    });
    return true;
  }

  // ── 확인 ──────────────────────────────────
  if (sub === '확인') {
    const userConfig = config.users[userId];

    const joinMsg = (userConfig?.join ?? config.defaultJoin).replace('{name}', displayName);
    const leaveMsg = (userConfig?.leave ?? config.defaultLeave).replace('{name}', displayName);
    const isCustomJoin = !!userConfig?.join;
    const isCustomLeave = !!userConfig?.leave;

    await interaction.reply({
      content: [
        `🔊 **내 음성 알림 메세지**`,
        `입장: ${joinMsg} ${isCustomJoin ? '*(커스텀)*' : '*(기본값)*'}`,
        `퇴장: ${leaveMsg} ${isCustomLeave ? '*(커스텀)*' : '*(기본값)*'}`,
        `음색:`,
        describeTone(userConfig, config),
      ].join('\n'),
      flags: 64,
    });
    return true;
  }

  // ── 초기화 ──────────────────────────────────
  if (sub === '초기화') {
    const type = interaction.options.getString('타입');

    if (!config.users[userId]) {
      await interaction.reply({ content: '이미 기본값으로 설정되어 있어요.', flags: 64 });
      return true;
    }

    if (type === 'all') {
      delete config.users[userId];
    } else {
      if (type === 'tone') {
        delete config.users[userId].voice;
        delete config.users[userId].pitch;
        delete config.users[userId].rate;
      } else {
        delete config.users[userId][type];
      }
      if (Object.keys(config.users[userId]).length === 0) {
        delete config.users[userId];
      }
    }

    saveConfig(config);

    const typeLabel = type === 'all' ? '전체' : type === 'join' ? '입장' : type === 'leave' ? '퇴장' : '음색';
    await interaction.reply({ content: `🔄 **${typeLabel} 메세지**를 기본값으로 초기화했어요.`, flags: 64 });
    return true;
  }

  return false;
}

module.exports = { command, handleInteraction };
