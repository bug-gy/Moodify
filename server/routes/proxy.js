const express = require('express');
const https = require('https');
const path = require('path');
const fs = require('fs');
const { getStreamUrl } = require('../services/musicApi');

const router = express.Router();

const streamUrlCache = new Map();
const CACHE_TTL = 10 * 60 * 1000;

let ytHeaders = null;
function getYtHeaders() {
  if (!ytHeaders) {
    try {
      ytHeaders = JSON.parse(
        fs.readFileSync(path.join(__dirname, '..', 'services', 'ytmusic_headers.json'), 'utf8')
      );
    } catch {
      ytHeaders = {};
    }
  }
  return ytHeaders;
}

router.all('/stream/:videoId', async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', process.env.CLIENT_URL || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range');
    return res.sendStatus(204);
  }

  try {
    const { videoId } = req.params;

    let streamUrl = streamUrlCache.get(videoId);
    if (!streamUrl) {
      streamUrl = await getStreamUrl(videoId);
      if (streamUrl) {
        streamUrlCache.set(videoId, streamUrl);
        setTimeout(() => streamUrlCache.delete(videoId), CACHE_TTL);
      }
    }

    if (!streamUrl) {
      return res.status(404).json({ error: 'Stream not found' });
    }

    const url = new URL(streamUrl);
    const headers = getYtHeaders();

    const requestHeaders = {
      'User-Agent': headers['User-Agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Referer: 'https://music.youtube.com/',
      Origin: 'https://music.youtube.com',
      Cookie: headers.Cookie || '',
    };

    if (req.headers.range) {
      requestHeaders.Range = req.headers.range;
    }

    const options = {
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'GET',
      headers: requestHeaders,
    };

    const proxyReq = https.request(options, (proxyRes) => {
      const responseHeaders = {
        'Content-Type': proxyRes.headers['content-type'] || 'audio/mp4',
        'Access-Control-Allow-Origin': process.env.CLIENT_URL || '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        'Accept-Ranges': 'bytes',
      };

      if (proxyRes.headers['content-length']) {
        responseHeaders['Content-Length'] = proxyRes.headers['content-length'];
      }
      if (proxyRes.headers['content-range']) {
        responseHeaders['Content-Range'] = proxyRes.headers['content-range'];
      }

      res.writeHead(proxyRes.statusCode, responseHeaders);
      proxyRes.pipe(res);
    });

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to proxy stream' });
      }
    });

    proxyReq.end();
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to proxy stream' });
    }
  }
});

module.exports = router;
