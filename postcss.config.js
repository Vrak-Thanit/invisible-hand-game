// postcss.config.js
module.exports = {
  plugins: {
    // 👇 This key must be the wrapper’s package name
    '@tailwindcss/postcss': {},
    // 👇 autoprefixer, as usual
    autoprefixer: {},
  }
};