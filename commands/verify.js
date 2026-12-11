// commands/verify.js

const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const { fetchLostArkProfile } = require('../services/lostark');

const command = new SlashCommandBuilder()
  .setName('인증패널')
  .setDescription('로스트아크 인증 안내 패널을 생성합니다.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .toJSON();

async function handleVerifyPanelCommand(interaction) {
  const embed = new EmbedBuilder()
    .setTitle('로스트아크 인증하기!')
    .setDescription(
      [
        '버튼을 누르면 닉네임을 입력받는 창이 표시돼요.',
        '닉네임을 입력하면 해당 캐릭터의 정보를 바탕으로,',
        '직업 역할, 서버 역할, 인증 역할을 지급하도록 설정할 수 있어요.',
        `모든 완료시 **${process.env.TARGET_GUILD_NAME}** 에 인증이 완료됩니다!`,
      ].join('\n')
    )
    .setColor(0x5865f2);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('open_verify_modal')
      .setLabel('인증하기')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('✅')
  );

  await interaction.reply({
    embeds: [embed],
    components: [row],
  });
}

async function handleOpenVerifyModal(interaction) {
  const modal = new ModalBuilder()
    .setCustomId('lostark_verify_modal')
    .setTitle('로스트아크 인증');

  const characterInput = new TextInputBuilder()
    .setCustomId('character_name')
    .setLabel('캐릭터 이름')
    .setPlaceholder('인증할 캐릭터 이름을 입력하세요')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(12);

  const row = new ActionRowBuilder().addComponents(characterInput);
  modal.addComponents(row);

  await interaction.showModal(modal);
}

async function handleVerifyModalSubmit(interaction) {
  const characterName = interaction.fields
    .getTextInputValue('character_name')
    .trim();

  await interaction.reply({
    content: '인증을 확인하는 중이야. 잠시만 기다려줘.',
    flags: 64, // ephemeral
  });

  const profile = await fetchLostArkProfile(characterName);

  if (!profile) {
    await interaction.editReply(
      `❌ 캐릭터 \`${characterName}\` 을(를) 찾지 못했어. 이름을 다시 확인해줘.`
    );
    return;
  }

  const apiGuildName = (profile.GuildName || '').trim();
  const targetGuildName = (process.env.TARGET_GUILD_NAME || '').trim();

  if (!apiGuildName) {
    await interaction.editReply(
      `❌ \`${characterName}\` 캐릭터의 길드 정보가 없어서 인증할 수 없어.`
    );
    return;
  }

  if (apiGuildName !== targetGuildName) {
    await interaction.editReply(
      [
        '❌ 길드명이 일치하지 않아 인증할 수 없어.',
        `- 입력 캐릭터: ${characterName}`,
        `- 조회된 길드: ${apiGuildName}`,
        `- 설정된 길드: ${targetGuildName}`,
      ].join('\n')
    );
    return;
  }

  const member = await interaction.guild.members.fetch(interaction.user.id);

  // 인증 역할 지급
  if (!member.roles.cache.has(process.env.VERIFY_ROLE_ID)) {
    await member.roles.add(process.env.VERIFY_ROLE_ID);
  }

  await interaction.editReply(
    [
      '✅ 로스트아크 길드 인증이 완료됐어.',
      `- 캐릭터: ${characterName}`,
      `- 길드: ${apiGuildName}`,
      '인증 역할을 지급했어.',
    ].join('\n')
  );
}

async function handleInteraction(interaction) {
  // 1) /인증패널
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === '인증패널') {
      await handleVerifyPanelCommand(interaction);
      return true;
    }
  }

  // 2) 버튼 클릭 -> 모달 열기
  if (interaction.isButton()) {
    if (interaction.customId === 'open_verify_modal') {
      await handleOpenVerifyModal(interaction);
      return true;
    }
  }

  // 3) 모달 제출 -> 인증 처리
  if (interaction.isModalSubmit()) {
    if (interaction.customId === 'lostark_verify_modal') {
      await handleVerifyModalSubmit(interaction);
      return true;
    }
  }

  return false;
}

module.exports = {
  command,
  handleInteraction,
};