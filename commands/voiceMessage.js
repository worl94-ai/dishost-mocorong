// commands/voiceMessage.js

const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder } = require('discord.js');

const CONFIG_PATH = path.join(__dirname, '..', 'voiceMessages.json');

// 설정 파일 읽기
function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    return {
      defaultJoin: '두둥 {name} 님 입장',
      defaultLeave: '간다 {name} 님 퇴장',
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
    sub.setName('확인')
      .setDescription('현재 설정된 내 메세지를 확인합니다. (배포 테스트2)')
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
            { name: '전체', value: 'all' },
          )
      )
  )
  .toJSON();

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
      delete config.users[userId][type];
      if (Object.keys(config.users[userId]).length === 0) {
        delete config.users[userId];
      }
    }

    saveConfig(config);

    const typeLabel = type === 'all' ? '전체' : type === 'join' ? '입장' : '퇴장';
    await interaction.reply({ content: `🔄 **${typeLabel} 메세지**를 기본값으로 초기화했어요.`, flags: 64 });
    return true;
  }

  return false;
}

module.exports = { command, handleInteraction };
