/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    // Markdown documents (the data center study in docs/reports) are
    // imported as source text and rendered with react-markdown.
    config.module.rules.push({ test: /\.md$/, type: "asset/source" });
    return config;
  },
};

export default nextConfig;
