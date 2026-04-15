import http from 'http';
import fs from 'fs';
import path from 'path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

export function createServer(port: number): http.Server {
  const server = http.createServer((req, res) => {
    let filePath = req.url === '/' ? '/index.html' : (req.url || '/index.html');
    
    // Prevent directory traversal
    filePath = path.normalize(filePath).replace(/^(\.\.\/)+/, '');
    
    const fullPath = path.join(__dirname, '..', 'public', filePath);
    const ext = path.extname(fullPath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    });
  });

  server.listen(port);
  return server;
}

// When run directly, start on port 3000
if (require.main === module) {
  const port = 3000;
  const server = createServer(port);
  server.on('listening', () => {
    console.log(`Calculator app running at http://localhost:${port}`);
  });
}
