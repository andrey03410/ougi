// The Ougi site (server/) is a separate Node package: keep it out of the app bundle.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const server = new RegExp(`^${__dirname.replace(/[/\\]/g, "[/\\\\]")}[/\\\\]server[/\\\\].*`);
config.resolver.blockList = [...[].concat(config.resolver.blockList ?? []), server];
module.exports = config;
