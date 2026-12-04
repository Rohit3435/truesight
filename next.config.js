/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["pdf-parse", "officeparser", "mammoth"],
};

module.exports = nextConfig;
