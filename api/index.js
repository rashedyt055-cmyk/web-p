// Vercel serverless entry: forwards every request to the existing Node server
const server = require('../server');
module.exports = (req, res) => server.emit('request', req, res);
