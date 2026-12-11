// commands/recruit.js

const fs = require('fs');
const path = require('path');

const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  AttachmentBuilder,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');

const { fetchLostArkProfile } = require('../services/lostark');

const RAID_IMAGES_DIR = path.join(__dirname, '..', 'assets', 'raids');

const RAID_CONFIG = {
  '지평의 성당': {
    difficulties: ['1단계', '2단계', '3단계'],
    mode: 'raid4',
    image: '지평의성당.webp',
  },
  '세르카': {
    difficulties: ['노말', '하드', '나이트메어'],
    mode: 'raid4',
    image: '세르카.webp',
  },
  '[종막]카제로스': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '카제로스.webp',
  },
  '벨가르딘': {
    difficulties: ['노말', '하드', '나이트메어'],
    mode: 'raid8',
    image: '벨가르딘.png',
  },
  '[4막]아르모체': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '아르모체.webp',
  },
  '[3막]모르둠': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '모르둠.jpg',
  },
  '[2막]아브렐슈드': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '아브렐슈드.webp',
  },
  '[1막]에기르': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '에기르.webp',
  },
  '[서막]에키드나': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: '에키드나.webp',
  },
  '베히모스': {
    difficulties: ['노말', '하드'],
    mode: 'raid16',
    image: null,
  },
  '카멘': {
    difficulties: ['노말', '하드'],
    mode: 'raid8',
    image: null,
  },
  '종겜': {
    difficulties: ['구구덕', '롤', '더 추가하길원하면 꼼이문의'],
    mode: 'free',
    image: null,
  },
};

const RAID_LIMITS = {
  raid4: {
    useSupport: true,
    dealerLimit: 3,
    supportLimit: 1,
    totalLimit: 4,
  },
  raid8: {
    useSupport: true,
    dealerLimit: 6,
    supportLimit: 2,
    totalLimit: 8,
  },
  raid16: {
    useSupport: true,
    dealerLimit: 12,
    supportLimit: 4,
    totalLimit: 16,
  },
  free: {
    useSupport: false,
    dealerLimit: null,
    supportLimit: 0,
    totalLimit: null,
  },
};

const SUPPORT_CLASSES = ['도화가', '홀리나이트', '발키리', '바드'];

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'recruitments.json');

const recruitCommand = new SlashCommandBuilder()
  .setName('모집')
  .setDescription('레이드 모집글을 포럼에 등록합니다.')
  .addStringOption(option =>
    option
      .setName('레이드')
      .setDescription('레이드 이름')
      .setRequired(true)
      .addChoices(
        { name: '세르카', value: '세르카' },
        { name: '지평의 성당', value: '지평의 성당' },
        { name: '[종막]카제로스', value: '[종막]카제로스' },
        { name: '벨가르딘', value: '벨가르딘' },
        { name: '[4막]아르모체', value: '[4막]아르모체' },
        { name: '[3막]모르둠', value: '[3막]모르둠' },
        { name: '[2막]아브렐슈드', value: '[2막]아브렐슈드' },
        { name: '[1막]에기르', value: '[1막]에기르' },
        { name: '[서막]에키드나', value: '[서막]에키드나' },
        { name: '베히모스', value: '베히모스' },
        { name: '카멘', value: '카멘' },
        { name: '종겜', value: '종겜' }
      )
  )
  .addStringOption(option =>
    option
      .setName('난이도')
      .setDescription('레이드에 맞는 난이도를 선택')
      .setRequired(true)
      .setAutocomplete(true)
  )
  .addIntegerOption(option =>
    option
      .setName('월')
      .setDescription('1~12월 중 원하는 월 선택 (생략 시 모달에서 입력)')
      .setRequired(false)
      .setMinValue(1)
      .setMaxValue(12)
  )
  .addIntegerOption(option =>
    option
      .setName('일')
      .setDescription('1~31일 중 원하는 일 선택 (생략 시 모달에서 입력)')
      .setRequired(false)
      .setMinValue(1)
      .setMaxValue(31)
  )
  .addIntegerOption(option =>
    option
      .setName('시')
      .setDescription('0~23시 중 원하는 시간 선택 (24시간제) (생략 시 모달에서 입력)')
      .setRequired(false)
      .setMinValue(0)
      .setMaxValue(23)
  )
  .addIntegerOption(option =>
    option
      .setName('분')
      .setDescription('0~59분 중 원하는 분 선택 (생략 시 모달에서 입력)')
      .setRequired(false)
      .setMinValue(0)
      .setMaxValue(59)
  )
  .toJSON();

const cleanupCommand = new SlashCommandBuilder()
  .setName('모집정리')
  .setDescription('삭제되었거나 존재하지 않는 모집글 데이터를 정리합니다.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .toJSON();

// ──────────────────────────────────────────────
// 경매 커맨드
// ──────────────────────────────────────────────

const auctionCommand = new SlashCommandBuilder()
  .setName('경매')
  .setDescription('경매 입찰 최적가를 계산합니다.')
  .addIntegerOption(option =>
    option
      .setName('시장가')
      .setDescription('아이템의 시장 기준 금액 (골드)')
      .setRequired(true)
      .setMinValue(1)
  )
  .addIntegerOption(option =>
    option
      .setName('인원')
      .setDescription('공격대 인원 수 — 생략하면 4/8/16인 전체 표시')
      .setRequired(false)
      .setMinValue(2)
      .setMaxValue(32)
  )
  .toJSON();

function calcDirect(marketPrice, members) {
  // 직접 사용 입찰가: 시장가 * (인원-1)/인원
  const ratio = (members - 1) / members;
  return Math.floor(marketPrice * ratio);
}

function calcResell(marketPrice, members) {
  // 판매 목적 입찰가: 시장가 * 0.95 * (인원-1)/인원 / 1.1
  const ratio = (members - 1) / members;
  return Math.floor(marketPrice * 0.95 * ratio / 1.1);
}

function calcResellBreakEven(marketPrice, members) {
  // 손익분기점: 시장가 * 0.95 * (인원-1)/인원
  const ratio = (members - 1) / members;
  return Math.floor(marketPrice * 0.95 * ratio);
}

function formatGold(value) {
  return `${value.toLocaleString('ko-KR')} 🪙`;
}

function buildAuctionBlock(marketPrice, members) {
  const resell = calcResell(marketPrice, members);
  const direct = calcDirect(marketPrice, members);

  // 판매 목적: 나는 (시장가*0.95) - 입찰가, 다른 사람들은 입찰가/(인원-1)
  const myResellShare = Math.floor(marketPrice * 0.95) - resell;
  const othersResellShare = Math.floor(resell / (members - 1));

  // 손익분기점: 시장가 * 0.95 * (인원-1)/인원
  const breakEven = calcResellBreakEven(marketPrice, members);

  // 직접 사용: 다른 사람들은 입찰가/(인원-1)
  const othersDirectShare = Math.floor(direct / (members - 1));

  const lines = [
    `🔴 **판매 목적일 경우**  **${formatGold(resell)}** 가 적당해요`,
    `-# 나는 **${formatGold(myResellShare)}** 가져가고,  다른 사람들은 **${formatGold(othersResellShare)}** 가져가요`,
    `-# 손익분기점은  **${formatGold(breakEven)}** 이에요`,
    ``,
    `━━━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `🔵 **직접 사용할 경우**  **${formatGold(direct)}** 가 적당해요`,
    `-# 다른 사람들은  **${formatGold(othersDirectShare)}** 가져가요`,
  ];

  return lines.join('\n');
}


function buildAuctionCopyButtons(resell, direct, breakEven, members) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`auction_copy_resell|${resell}|${members}`)
      .setLabel(`📋 판매 입찰가 복사 (${resell.toLocaleString('ko-KR')}골드)`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`auction_copy_direct|${direct}|${members}`)
      .setLabel(`📋 직접 입찰가 복사 (${direct.toLocaleString('ko-KR')}골드)`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`auction_copy_breakeven|${breakEven}|${members}`)
      .setLabel(`📋 손익분기점 복사 (${breakEven.toLocaleString('ko-KR')}골드)`)
      .setStyle(ButtonStyle.Secondary)
  );
}
async function handleAuctionCommand(interaction) {
  const marketPrice = interaction.options.getInteger('시장가');
  const selectedMembers = interaction.options.getInteger('인원');

  if (marketPrice <= 0) {
    await interaction.reply({
      content: '❌ 시장가는 1 이상의 값을 입력해줘.',
      flags: 64,
    });
    return;
  }

  if (selectedMembers !== null && selectedMembers < 2) {
    await interaction.reply({
      content: '❌ 인원은 2 이상의 값을 입력해줘.',
      flags: 64,
    });
    return;
  }

  const memberOptions = [4, 8];

  if (selectedMembers !== null) {
    const embed = new EmbedBuilder()
      .setTitle(`🏷️ 경매 입찰 최적가 — ${selectedMembers}인 기준`)
      .setDescription(
        `시장가: **${formatGold(marketPrice)}**\n\n` +
        buildAuctionBlock(marketPrice, selectedMembers)
      )
      .setColor(0xf0c040);

    const resell = calcResell(marketPrice, selectedMembers);
    const direct = calcDirect(marketPrice, selectedMembers);
    const breakEven = calcResellBreakEven(marketPrice, selectedMembers);
    const row = buildAuctionCopyButtons(resell, direct, breakEven, selectedMembers);

    await interaction.reply({ embeds: [embed], components: [row] });
    return;
  }

  for (let i = 0; i < memberOptions.length; i++) {
    const n = memberOptions[i];
    const embed = new EmbedBuilder()
      .setTitle(`🏷️ 경매 입찰 최적가 — ${n}인 기준`)
      .setDescription(`시장가: **${formatGold(marketPrice)}**\n\n` + buildAuctionBlock(marketPrice, n))
      .setColor(0xf0c040);

    const resell = calcResell(marketPrice, n);
    const direct = calcDirect(marketPrice, n);
    const breakEven = calcResellBreakEven(marketPrice, n);
    const row = buildAuctionCopyButtons(resell, direct, breakEven, n);

    if (i === 0) {
      await interaction.reply({ embeds: [embed], components: [row] });
    } else {
      await interaction.followUp({ embeds: [embed], components: [row] });
    }
  }
}

const recruitStore = new Map();

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '{}', 'utf8');
  }
}

function loadRecruitStore() {
  ensureDataFile();

  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);

    recruitStore.clear();

    for (const [threadId, data] of Object.entries(parsed)) {
      recruitStore.set(threadId, data);
    }

    console.log(`모집 데이터 로드 완료: ${recruitStore.size}개`);
  } catch (error) {
    console.error('모집 데이터 로드 실패:', error);
  }
}

function saveRecruitStore() {
  ensureDataFile();

  try {
    const plainObject = Object.fromEntries(recruitStore);
    fs.writeFileSync(DATA_FILE, JSON.stringify(plainObject, null, 2), 'utf8');
  } catch (error) {
    console.error('모집 데이터 저장 실패:', error);
  }
}

loadRecruitStore();

function getRaidRule(raid) {
  const config = RAID_CONFIG[raid];
  if (!config) return null;

  const limit = RAID_LIMITS[config.mode];
  if (!limit) return null;

  return {
    ...config,
    ...limit,
  };
}

function normalizeDifficulty(value) {
  return (value || '').trim();
}

function isValidDifficulty(raid, difficulty) {
  const rule = getRaidRule(raid);
  if (!rule) return false;
  return rule.difficulties.includes(normalizeDifficulty(difficulty));
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function isValidDateParts(month, day, hour, minute) {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23) return false;
  if (minute < 0 || minute > 59) return false;

  const year = new Date().getFullYear();
  const testDate = new Date(year, month - 1, day);

  return (
    testDate.getFullYear() === year &&
    testDate.getMonth() === month - 1 &&
    testDate.getDate() === day
  );
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function buildScheduleText(month, day, hour, minute) {
  if (month == null || day == null || hour == null || minute == null) {
    return '날짜미정';
  }
  const year = new Date().getFullYear();
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return `${year}.${pad2(month)}.${pad2(day)}(${weekday}) ${pad2(hour)}:${pad2(minute)}`;
}

function formatWholeNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numeric = Number(String(value).replace(/,/g, ''));
  if (Number.isFinite(numeric)) {
    return Math.floor(numeric).toLocaleString('ko-KR');
  }

  return String(value);
}

function formatParticipant(participant, role = 'dealer') {
  const roleIcon = role === 'support' ? '🛡' : '⚔';

  if (!participant.itemLevel && !participant.className) {
    return `<@${participant.userId}>`;
  }

  const statParts = [];

  const levelText = formatWholeNumber(participant.itemLevel) ?? participant.itemLevel;
  statParts.push(`🔹Lv.${levelText}`);

  if (participant.className) {
    statParts.push(`🔸${participant.className}`);
  }

  const combatPowerText = formatWholeNumber(participant.combatPower);
  if (combatPowerText) {
    statParts.push(`⚡전투력 ${combatPowerText}`);
  }

  return [
    `<@${participant.userId}> ${roleIcon} ${participant.characterName}`,
    statParts.join('  '),
  ].join('\n');
}

function getAllParticipantMentions(data) {
  const uniqueUserIds = new Set([
    ...data.dealers.map(entry => entry.userId),
    ...data.supports.map(entry => entry.userId),
  ]);

  if (uniqueUserIds.size === 0) {
    return '없음';
  }

  return [...uniqueUserIds].map(userId => `<@${userId}>`).join(', ');
}

function buildNoticeContent(data, threadUrl) {
  return [
    `${data.scheduleText} - ${data.raid} : ${data.difficulty}`,
    `참여자 : ${getAllParticipantMentions(data)}`,
    `포럼 링크 : ${threadUrl}`,
  ].join('\n');
}

function buildRaidAttachment(raid) {
  const config = RAID_CONFIG[raid];
  if (!config?.image) return null;

  const filePath = path.join(RAID_IMAGES_DIR, config.image);
  if (!fs.existsSync(filePath)) return null;

  return new AttachmentBuilder(filePath, { name: config.image });
}

function buildRecruitEmbed(data) {
  const rule = getRaidRule(data.raid);
  const config = RAID_CONFIG[data.raid];
  const imageName = config?.image ?? null;

  if (!rule) {
    const embed = new EmbedBuilder()
      .setTitle(`[${data.raid} : ${data.difficulty}] ${data.message} [${data.scheduleText}]`)
      .setDescription(`공격대 생성자 : <@${data.ownerId}>`);
    if (imageName) embed.setImage(`attachment://${imageName}`);
    return embed;
  }

  const dealerText = data.dealers.length
    ? data.dealers.map(p => formatParticipant(p, 'dealer')).join('\n')
    : '- 없음 -';

  const supportText = data.supports.length
    ? data.supports.map(p => formatParticipant(p, 'support')).join('\n')
    : '- 없음 -';

  const lines = [
    `공격대 생성자 : <@${data.ownerId}>`,
    '',
  ];

  if (!rule.useSupport) {
    lines.push(
      rule.totalLimit
        ? `참여자 (${data.dealers.length}/${rule.totalLimit})`
        : `참여자 (${data.dealers.length})`
    );
    lines.push(dealerText);
  } else {
    lines.push(`⚔ 딜러 (${data.dealers.length}/${rule.dealerLimit})`);
    lines.push(dealerText);
    lines.push('');
    lines.push(`🛡 서포터 (${data.supports.length}/${rule.supportLimit})`);
    lines.push(supportText);
  }

  const embed = new EmbedBuilder()
    .setTitle(`[${data.raid} : ${data.difficulty}] ${data.message} [${data.scheduleText}]`)
    .setDescription(lines.join('\n'));

  if (imageName) embed.setImage(`attachment://${imageName}`);

  return embed;
}

function buildRecruitButtons(raid) {
  const rule = getRaidRule(raid);

  if (!rule) {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('recruit_cancel')
        .setLabel('참가취소')
        .setStyle(ButtonStyle.Danger)
    );
  }

  if (!rule.useSupport) {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('recruit_join_free')
        .setLabel('참가신청')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('recruit_cancel')
        .setLabel('참가취소')
        .setStyle(ButtonStyle.Danger)
    );
  }

  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('recruit_join_dealer')
      .setLabel('딜러참가')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('recruit_join_support')
      .setLabel('서포터참가')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('recruit_cancel')
      .setLabel('참가취소')
      .setStyle(ButtonStyle.Danger)
  );
}

function buildManageButtons() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('recruit_edit_schedule')
      .setLabel('일정수정')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('recruit_delete_post')
      .setLabel('포럼삭제')
      .setStyle(ButtonStyle.Danger)
  );
}

function buildRecruitComponents(raid) {
  return [buildRecruitButtons(raid), buildManageButtons()];
}

function isRecruitOwner(interaction, data) {
  return !!data && interaction.user.id === data.ownerId;
}

async function handleDifficultyAutocomplete(interaction) {
  const focusedOption = interaction.options.getFocused(true);

  if (focusedOption.name !== '난이도') {
    await interaction.respond([]);
    return;
  }

  const raid = interaction.options.getString('레이드');
  const input = normalizeDifficulty(focusedOption.value);
  const rule = getRaidRule(raid);

  if (!raid || !rule) {
    await interaction.respond([]);
    return;
  }

  const choices = rule.difficulties
    .filter(value => value.includes(input))
    .slice(0, 25)
    .map(value => ({ name: value, value }));

  await interaction.respond(choices);
}

async function openRecruitModal(interaction) {
  const raid = interaction.options.getString('레이드');
  const difficulty = normalizeDifficulty(interaction.options.getString('난이도'));
  const month = interaction.options.getInteger('월');
  const day = interaction.options.getInteger('일');
  const hour = interaction.options.getInteger('시');
  const minute = interaction.options.getInteger('분');

  if (!isValidDifficulty(raid, difficulty)) {
    const rule = getRaidRule(raid);
    const allowed = rule?.difficulties.join(', ') || '설정 없음';

    await interaction.reply({
      content: `❌ ${raid}의 가능한 난이도는 다음과 같아: ${allowed}`,
      flags: 64,
    });
    return;
  }

  // 날짜가 모두 입력된 경우 미리 유효성 검사
  const hasDate = month !== null && day !== null && hour !== null && minute !== null;
  if (hasDate && !isValidDateParts(month, day, hour, minute)) {
    await interaction.reply({
      content: '❌ 날짜 또는 시간이 올바르지 않아. 다시 확인해줘.',
      flags: 64,
    });
    return;
  }

  // customId에 날짜 포함 여부 표시 (없으면 'x' 처리)
  const m = month ?? 'x';
  const d = day ?? 'x';
  const h = hour ?? 'x';
  const min = minute ?? 'x';

  const modal = new ModalBuilder()
    .setCustomId(`recruit_modal|${raid}|${difficulty}|${m}|${d}|${h}|${min}`)
    .setTitle('레이드 모집 등록');

  const messageInput = new TextInputBuilder()
    .setCustomId('recruit_message')
    .setLabel('메시지')
    .setPlaceholder('예: 트라이 가실분 구합니다')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(200);

  modal.addComponents(new ActionRowBuilder().addComponents(messageInput));

  await interaction.showModal(modal);
}

async function sendNoticeMessage(guild, data, thread) {
  const noticeChannelId = process.env.RAID_NOTICE_CHANNEL_ID;
  const noticeChannel = await guild.channels.fetch(noticeChannelId).catch(() => null);

  if (!noticeChannel || noticeChannel.type !== ChannelType.GuildText) {
    console.error('일정 안내 채널을 찾을 수 없거나 일반 텍스트 채널이 아님');
    return null;
  }

  const content = buildNoticeContent(data, thread.url);
  const sentMessage = await noticeChannel.send({ content });

  return {
    channelId: noticeChannel.id,
    messageId: sentMessage.id,
  };
}

async function refreshNoticeMessage(guild, threadId, data) {
  if (!data.noticeChannelId || !data.noticeMessageId) {
    return;
  }

  const noticeChannel = await guild.channels.fetch(data.noticeChannelId).catch(() => null);
  if (!noticeChannel || noticeChannel.type !== ChannelType.GuildText) {
    return;
  }

  const thread = await guild.channels.fetch(threadId).catch(() => null);
  if (!thread) {
    return;
  }

  const message = await noticeChannel.messages.fetch(data.noticeMessageId).catch(() => null);
  if (!message) {
    const recreated = await sendNoticeMessage(guild, data, thread);
    if (recreated) {
      data.noticeChannelId = recreated.channelId;
      data.noticeMessageId = recreated.messageId;
      recruitStore.set(threadId, data);
      saveRecruitStore();
    }
    return;
  }

  await message.edit({
    content: buildNoticeContent(data, thread.url),
  });
}

async function deleteNoticeMessage(guild, data) {
  if (!data.noticeChannelId || !data.noticeMessageId) {
    return;
  }

  const noticeChannel = await guild.channels.fetch(data.noticeChannelId).catch(() => null);
  if (!noticeChannel || noticeChannel.type !== ChannelType.GuildText) {
    return;
  }

  const message = await noticeChannel.messages.fetch(data.noticeMessageId).catch(() => null);
  if (!message) {
    return;
  }

  await message.delete().catch(() => {});
}

async function createRecruitPost(interaction) {
  const [, raid, difficulty, rawMonth, rawDay, rawHour, rawMinute] = interaction.customId.split('|');
  const message = interaction.fields.getTextInputValue('recruit_message').trim();

  const month = rawMonth !== 'x' ? Number(rawMonth) : null;
  const day = rawDay !== 'x' ? Number(rawDay) : null;
  const hour = rawHour !== 'x' ? Number(rawHour) : null;
  const minute = rawMinute !== 'x' ? Number(rawMinute) : null;

  const forumChannelId = process.env.RAID_FORUM_CHANNEL_ID;
  const forumChannel = await interaction.guild.channels.fetch(forumChannelId).catch(() => null);

  if (!forumChannel) {
    await interaction.reply({
      content: '❌ 포럼 채널을 찾을 수 없어. ENV 설정을 확인해줘.',
      flags: 64,
    });
    return;
  }

  if (forumChannel.type !== ChannelType.GuildForum) {
    await interaction.reply({
      content: '❌ 설정된 채널이 포럼 채널이 아니야.',
      flags: 64,
    });
    return;
  }

  const scheduleText = buildScheduleText(month, day, hour, minute);

  const postTitle = `[${raid} : ${difficulty}] ${message} [${scheduleText}]`;

  const recruitData = {
    ownerId: interaction.user.id,
    raid,
    difficulty,
    message,
    schedule: { month, day, hour, minute },
    scheduleText,
    dealers: [],
    supports: [],
    noticeChannelId: null,
    noticeMessageId: null,
  };

  const embed = buildRecruitEmbed(recruitData);
  const components = buildRecruitComponents(recruitData.raid);
  const attachment = buildRaidAttachment(recruitData.raid);

  const thread = await forumChannel.threads.create({
    name: postTitle,
    message: {
      embeds: [embed],
      components,
      ...(attachment ? { files: [attachment] } : {}),
    },
  });

  const noticeInfo = await sendNoticeMessage(interaction.guild, recruitData, thread);
  if (noticeInfo) {
    recruitData.noticeChannelId = noticeInfo.channelId;
    recruitData.noticeMessageId = noticeInfo.messageId;
  }

  recruitStore.set(thread.id, recruitData);
  saveRecruitStore();

  await interaction.reply({
    content: `✅ 모집글을 등록했어: <#${thread.id}>`,
    flags: 64,
  });
}

async function openJoinModal(interaction, roleType) {
  const title =
    roleType === 'dealer'
      ? '딜러 참가 신청'
      : roleType === 'support'
        ? '서포터 참가 신청'
        : '참가 신청';

  const modal = new ModalBuilder()
    .setCustomId(`recruit_join_modal|${roleType}`)
    .setTitle(title);

  const characterInput = new TextInputBuilder()
    .setCustomId('character_name')
    .setLabel('참여 캐릭터명')
    .setPlaceholder('캐릭터명을 입력하세요')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(12);

  const row = new ActionRowBuilder().addComponents(characterInput);
  modal.addComponents(row);

  await interaction.showModal(modal);
}

async function handleFreeJoin(interaction) {
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);
  const rule = getRaidRule(data?.raid);

  if (!data || !rule || rule.useSupport) {
    await interaction.reply({
      content: '❌ 이 모집글은 종겜 참가 방식이 아니야.',
      flags: 64,
    });
    return;
  }

  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  const displayName = member?.displayName || interaction.user.globalName || interaction.user.username;

  const participant = {
    userId: interaction.user.id,
    characterName: displayName,
    className: null,
    itemLevel: null,
    combatPower: null,
  };

  data.dealers = data.dealers.filter(entry => entry.userId !== interaction.user.id);
  data.supports = data.supports.filter(entry => entry.userId !== interaction.user.id);

  data.dealers.push(participant);

  recruitStore.set(threadId, data);
  saveRecruitStore();

  const embed = buildRecruitEmbed(data);
  const components = buildRecruitComponents(data.raid);
  const attachment = buildRaidAttachment(data.raid);

  await refreshNoticeMessage(interaction.guild, threadId, data);

  await interaction.update({
    embeds: [embed],
    components,
    ...(attachment ? { files: [attachment] } : {}),
  });
}

async function handleJoinModal(interaction) {
  const [, roleType] = interaction.customId.split('|');
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);
  const rule = getRaidRule(data?.raid);

  if (!data || !rule) {
    await interaction.reply({
      content: '❌ 이 모집글 데이터가 저장소에 없어. 다시 등록해야 해.',
      flags: 64,
    });
    return;
  }

  const characterName = interaction.fields.getTextInputValue('character_name').trim();
  const profile = await fetchLostArkProfile(characterName);

  if (!profile) {
    await interaction.reply({
      content: `❌ 캐릭터 \`${characterName}\` 을(를) 찾지 못했어.`,
      flags: 64,
    });
    return;
  }

  const className = profile.CharacterClassName || '알 수 없음';

  if (rule.useSupport && roleType === 'support' && !SUPPORT_CLASSES.includes(className)) {
    await interaction.reply({
      content: `❌ 서포터는 ${SUPPORT_CLASSES.join(', ')} 클래스만 신청할 수 있어. 현재 클래스: ${className}`,
      flags: 64,
    });
    return;
  }

  const resolvedName = profile.CharacterName || characterName;

  const participant = {
    userId: interaction.user.id,
    characterName: resolvedName,
    className,
    itemLevel: profile.ItemAvgLevel || '알 수 없음',
    combatPower: profile.CombatPower ?? null,
  };

  // 같은 캐릭터명이 이미 등록되어 있으면 중복 방지
  const alreadyInDealer = data.dealers.some(e => e.characterName === resolvedName);
  const alreadyInSupport = data.supports.some(e => e.characterName === resolvedName);

  if (alreadyInDealer || alreadyInSupport) {
    await interaction.reply({
      content: `❌ \`${resolvedName}\` 은(는) 이미 참가 중이야.`,
      flags: 64,
    });
    return;
  }

  if (!rule.useSupport) {
    data.dealers.push(participant);
  } else if (roleType === 'dealer') {
    if (data.dealers.length >= rule.dealerLimit) {
      await interaction.reply({
        content: '❌ 딜러 자리가 가득 찼어.',
        flags: 64,
      });
      return;
    }
    data.dealers.push(participant);
  } else if (roleType === 'support') {
    if (data.supports.length >= rule.supportLimit) {
      await interaction.reply({
        content: '❌ 서포터 자리가 가득 찼어.',
        flags: 64,
      });
      return;
    }
    data.supports.push(participant);
  }

  recruitStore.set(threadId, data);
  saveRecruitStore();

  const embed = buildRecruitEmbed(data);
  const components = buildRecruitComponents(data.raid);
  const attachment = buildRaidAttachment(data.raid);

  await refreshNoticeMessage(interaction.guild, threadId, data);

  await interaction.update({
    embeds: [embed],
    components,
    ...(attachment ? { files: [attachment] } : {}),
  });
}

async function handleRecruitCancel(interaction) {
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.reply({
      content: '❌ 이 모집글 데이터가 저장소에 없어. 다시 등록해야 해.',
      flags: 64,
    });
    return;
  }

  const myEntries = [
    ...data.dealers.filter(e => e.userId === interaction.user.id),
    ...data.supports.filter(e => e.userId === interaction.user.id),
  ];

  if (myEntries.length === 0) {
    await interaction.reply({
      content: '❌ 참가 중인 캐릭터가 없어.',
      flags: 64,
    });
    return;
  }

  // 캐릭터당 취소 버튼 생성 (Discord는 한 행에 버튼 최대 5개, 행은 최대 5개)
  const rows = [];
  for (let i = 0; i < Math.min(myEntries.length, 25); i += 5) {
    const chunk = myEntries.slice(i, i + 5);
    const row = new ActionRowBuilder().addComponents(
      chunk.map(e =>
        new ButtonBuilder()
          .setCustomId(`recruit_cancel_char|${e.characterName}`)
          .setLabel(`${e.characterName} 취소`)
          .setStyle(ButtonStyle.Danger)
      )
    );
    rows.push(row);
  }

  await interaction.reply({
    content: '취소할 캐릭터를 선택해줘.',
    components: rows,
    flags: 64,
  });
}

async function handleRecruitCancelChar(interaction) {
  const [, cancelName] = interaction.customId.split('|');
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.update({
      content: '❌ 이 모집글 데이터가 저장소에 없어.',
      components: [],
    });
    return;
  }

  const isMyDealer = data.dealers.some(e => e.userId === interaction.user.id && e.characterName === cancelName);
  const isMySupport = data.supports.some(e => e.userId === interaction.user.id && e.characterName === cancelName);

  if (!isMyDealer && !isMySupport) {
    await interaction.update({
      content: '❌ 해당 캐릭터는 내 참가 목록에 없어.',
      components: [],
    });
    return;
  }

  data.dealers = data.dealers.filter(e => !(e.userId === interaction.user.id && e.characterName === cancelName));
  data.supports = data.supports.filter(e => !(e.userId === interaction.user.id && e.characterName === cancelName));

  recruitStore.set(threadId, data);
  saveRecruitStore();

  const embed = buildRecruitEmbed(data);
  const components = buildRecruitComponents(data.raid);
  const attachment = buildRaidAttachment(data.raid);

  await refreshNoticeMessage(interaction.guild, threadId, data);

  await interaction.update({
    content: `✅ ${cancelName} 참가를 취소했어.`,
    components: [],
  });

  const starterMessage = await interaction.channel.fetchStarterMessage().catch(() => null);
  if (starterMessage) {
    await starterMessage.edit({
      embeds: [embed],
      components,
      ...(attachment ? { files: [attachment] } : {}),
    }).catch(console.error);
  }
}

async function openEditScheduleModal(interaction) {
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.reply({
      content: '❌ 이 모집글 데이터가 저장소에 없어.',
      flags: 64,
    });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`recruit_edit_schedule_modal|${threadId}`)
    .setTitle('공격대 일정 수정');

  const monthInput = new TextInputBuilder()
    .setCustomId('month')
    .setLabel('월 (1~12, 비우면 미정)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(data.schedule.month != null ? String(data.schedule.month) : '')
    .setMaxLength(2);

  const dayInput = new TextInputBuilder()
    .setCustomId('day')
    .setLabel('일 (1~31, 비우면 미정)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(data.schedule.day != null ? String(data.schedule.day) : '')
    .setMaxLength(2);

  const hourInput = new TextInputBuilder()
    .setCustomId('hour')
    .setLabel('시 (0~23, 비우면 미정)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(data.schedule.hour != null ? String(data.schedule.hour) : '')
    .setMaxLength(2);

  const minuteInput = new TextInputBuilder()
    .setCustomId('minute')
    .setLabel('분 (0~59, 비우면 미정)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(data.schedule.minute != null ? String(data.schedule.minute) : '')
    .setMaxLength(2);

  modal.addComponents(
    new ActionRowBuilder().addComponents(monthInput),
    new ActionRowBuilder().addComponents(dayInput),
    new ActionRowBuilder().addComponents(hourInput),
    new ActionRowBuilder().addComponents(minuteInput),
  );

  await interaction.showModal(modal);
}

async function handleEditScheduleModal(interaction) {
  const [, threadId] = interaction.customId.split('|');
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.reply({
      content: '❌ 이 모집글 데이터가 저장소에 없어.',
      flags: 64,
    });
    return;
  }

  const monthRaw = interaction.fields.getTextInputValue('month').trim();
  const dayRaw = interaction.fields.getTextInputValue('day').trim();
  const hourRaw = interaction.fields.getTextInputValue('hour').trim();
  const minuteRaw = interaction.fields.getTextInputValue('minute').trim();

  // 숫자 또는 빈값만 허용
  for (const [label, val] of [['월', monthRaw], ['일', dayRaw], ['시', hourRaw], ['분', minuteRaw]]) {
    if (val !== '' && !/^\d+$/.test(val)) {
      await interaction.reply({
        content: `❌ ${label}은 숫자만 입력할 수 있어. (비우면 미정으로 처리돼)`,
        flags: 64,
      });
      return;
    }
  }

  const month = monthRaw !== '' ? Number(monthRaw) : null;
  const day = dayRaw !== '' ? Number(dayRaw) : null;
  const hour = hourRaw !== '' ? Number(hourRaw) : null;
  const minute = minuteRaw !== '' ? Number(minuteRaw) : null;

  // 하나라도 입력했으면 유효성 검사 (모두 비우면 미정으로 통과)
  const hasAny = month !== null || day !== null || hour !== null || minute !== null;
  const hasAll = month !== null && day !== null && hour !== null && minute !== null;
  if (hasAny && !hasAll) {
    await interaction.reply({
      content: '❌ 날짜는 월/일/시/분 모두 입력하거나, 모두 비워서 미정으로 처리해줘.',
      flags: 64,
    });
    return;
  }

  if (hasAll && !isValidDateParts(month, day, hour, minute)) {
    await interaction.reply({
      content: '❌ 날짜 또는 시간이 올바르지 않아. 월 1~12 / 일 1~31 / 시 0~23 / 분 0~59 범위로 입력해줘.',
      flags: 64,
    });
    return;
  }

  data.schedule = { month, day, hour, minute };
  data.scheduleText = buildScheduleText(month, day, hour, minute);

  recruitStore.set(threadId, data);
  saveRecruitStore();

  const newTitle = `[${data.raid} : ${data.difficulty}] ${data.message} [${data.scheduleText}]`;
  const embed = buildRecruitEmbed(data);
  const components = buildRecruitComponents(data.raid);
  const attachment = buildRaidAttachment(data.raid);

  const starterMessage = await interaction.channel.fetchStarterMessage().catch(() => null);
  if (starterMessage) {
    await starterMessage.edit({
      embeds: [embed],
      components,
      ...(attachment ? { files: [attachment] } : {}),
    }).catch(console.error);
  }

  if (interaction.channel?.name !== newTitle) {
    await interaction.channel.setName(newTitle).catch(console.error);
  }

  await refreshNoticeMessage(interaction.guild, threadId, data);

  await interaction.reply({
    content: `✅ 일정이 ${data.scheduleText} 로 수정되었어.`,
    flags: 64,
  });
}

async function askDeleteRecruitPost(interaction) {
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.reply({
      content: '❌ 이 모집글 데이터가 저장소에 없어.',
      flags: 64,
    });
    return;
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('recruit_delete_confirm')
      .setLabel('정말 삭제')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('recruit_delete_cancel')
      .setLabel('취소')
      .setStyle(ButtonStyle.Secondary)
  );

  await interaction.reply({
    content: '⚠️ 이 모집 포럼글과 연결된 안내 메시지를 삭제할까?',
    components: [row],
    flags: 64,
  });
}

async function handleDeleteRecruitPost(interaction) {
  const threadId = interaction.channel?.id;
  const data = recruitStore.get(threadId);

  if (!data) {
    await interaction.update({
      content: '❌ 이 모집글 데이터가 이미 없거나 정리되었어.',
      components: [],
    });
    return;
  }

  await deleteNoticeMessage(interaction.guild, data);

  recruitStore.delete(threadId);
  saveRecruitStore();

  await interaction.update({
    content: '✅ 모집글을 삭제할게.',
    components: [],
  });

  await interaction.channel.delete('공격대 생성자 요청으로 모집 포럼 삭제').catch(console.error);
}

async function handleDeleteRecruitCancel(interaction) {
  await interaction.update({
    content: '취소했어.',
    components: [],
  });
}

async function cleanupDeletedRecruitments(guild) {
  const forumChannelId = process.env.RAID_FORUM_CHANNEL_ID;
  const forumChannel = await guild.channels.fetch(forumChannelId).catch(() => null);

  if (!forumChannel || forumChannel.type !== ChannelType.GuildForum) {
    console.error('자동 모집 정리 실패: 포럼 채널을 찾을 수 없거나 포럼 채널이 아님');
    return { removedCount: 0, failed: true };
  }

  let removedCount = 0;

  for (const threadId of [...recruitStore.keys()]) {
    const data = recruitStore.get(threadId);

    const thread =
      forumChannel.threads.cache.get(threadId) ||
      await guild.channels.fetch(threadId).catch(() => null);

    if (!thread) {
      if (data) {
        await deleteNoticeMessage(guild, data);
      }

      recruitStore.delete(threadId);
      removedCount += 1;
    }
  }

  saveRecruitStore();

  return { removedCount, failed: false };
}

async function handleDeletedRecruitThread(guild, threadId) {
  const data = recruitStore.get(threadId);

  if (!data) {
    return { removed: false };
  }

  await deleteNoticeMessage(guild, data);

  recruitStore.delete(threadId);
  saveRecruitStore();

  return { removed: true };
}

async function handleCleanupCommand(interaction) {
  const result = await cleanupDeletedRecruitments(interaction.guild);

  if (result.failed) {
    await interaction.reply({
      content: '❌ 포럼 채널을 찾을 수 없거나 포럼 채널이 아니야.',
      flags: 64,
    });
    return;
  }

  if (result.removedCount === 0) {
    await interaction.reply({
      content: '✅ 정리할 삭제된 모집글 데이터가 없어.',
      flags: 64,
    });
    return;
  }

  await interaction.reply({
    content: `✅ 삭제된 모집글 데이터 ${result.removedCount}개를 정리했어.`,
    flags: 64,
  });
}

async function handleInteraction(interaction) {
  if (interaction.isAutocomplete()) {
    if (interaction.commandName === '모집') {
      await handleDifficultyAutocomplete(interaction);
      return true;
    }
  }

  if (interaction.isChatInputCommand() && interaction.commandName === '모집') {
    if (interaction.channelId !== process.env.RECRUIT_COMMAND_CHANNEL_ID) {
      await interaction.reply({
        content: '❌ 이 명령어는 지정된 모집 채널에서만 사용할 수 있어.',
        flags: 64,
      });
      return true;
    }

    await openRecruitModal(interaction);
    return true;
  }

  if (interaction.isChatInputCommand() && interaction.commandName === '모집정리') {
    await handleCleanupCommand(interaction);
    return true;
  }

  if (interaction.isChatInputCommand() && interaction.commandName === '경매') {
    await handleAuctionCommand(interaction);
    return true;
  }

  if (
    interaction.isButton() &&
    (
      interaction.customId.startsWith('auction_copy_resell|') ||
      interaction.customId.startsWith('auction_copy_direct|') ||
      interaction.customId.startsWith('auction_copy_breakeven|')
    )
  ) {
    const parts = interaction.customId.split('|');
    const type = parts[0];
    const amount = parts[1];
    const labelMap = {
      auction_copy_resell: '🔴 판매 목적 입찰가',
      auction_copy_direct: '🔵 직접 사용 입찰가',
      auction_copy_breakeven: '🟡 손익분기점',
    };
    const label = labelMap[type] ?? '📋 복사용 값';
    const copyAmount = String(Number(amount));

    await interaction.reply({
      content:
        `${label}\n` +
        `\`\`\`\n${copyAmount}\n\`\`\`\n` +
        `데스크톱 Discord에서는 코드 블록 우측 상단의 복사 버튼으로 바로 복사할 수 있어요.\n` +
        `모바일에서는 숫자를 길게 눌러 복사해 주세요.`,
      flags: 64,
    });
    return true;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('recruit_modal|')) {
    await createRecruitPost(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_join_dealer') {
    await openJoinModal(interaction, 'dealer');
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_join_support') {
    await openJoinModal(interaction, 'support');
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_join_free') {
    await handleFreeJoin(interaction);
    return true;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('recruit_join_modal|')) {
    await handleJoinModal(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_edit_schedule') {
    await openEditScheduleModal(interaction);
    return true;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('recruit_edit_schedule_modal|')) {
    await handleEditScheduleModal(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_delete_post') {
    await askDeleteRecruitPost(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_delete_confirm') {
    await handleDeleteRecruitPost(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_delete_cancel') {
    await handleDeleteRecruitCancel(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId === 'recruit_cancel') {
    await handleRecruitCancel(interaction);
    return true;
  }

  if (interaction.isButton() && interaction.customId.startsWith('recruit_cancel_char|')) {
    await handleRecruitCancelChar(interaction);
    return true;
  }

  return false;
}

module.exports = {
  commands: [recruitCommand, cleanupCommand, auctionCommand],
  handleInteraction,
  cleanupDeletedRecruitments,
  handleDeletedRecruitThread,
};