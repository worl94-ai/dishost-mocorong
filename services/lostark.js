// services/lostark.js

async function fetchLostArkProfile(characterName) {
  const url =
    `https://developer-lostark.game.onstove.com/armories/characters/` +
    `${encodeURIComponent(characterName)}/profiles`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      authorization: `bearer ${process.env.LOSTARK_API_KEY}`,
    },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`로스트아크 API 오류: ${response.status} / ${text}`);
  }

  return response.json();
}

module.exports = {
  fetchLostArkProfile,
};