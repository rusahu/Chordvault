function displayName({ displayName: chosen, username, googleName, email }) {
  const local = chosen?.trim() || username?.trim();
  if (local) return local;
  const profile = googleName?.trim();
  return profile && profile.toLowerCase() !== email?.trim().toLowerCase() ? profile : null;
}

const omitEmptyDisplayName = (key, value) => key === 'display_name' && value === null ? undefined : value;

module.exports = { displayName, omitEmptyDisplayName };
