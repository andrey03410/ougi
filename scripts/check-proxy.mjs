// Logging proxy between the phone and the stand's Hibiki, for checks of the download queue
// (mobile-check §6а). One line per media request: start end status bytes ok|cut range active url.
// Env: LOG — log file; RATE — shared limit for /files/ in bits per second, none by default.
import fs from "node:fs";
import http from "node:http";
import { Transform } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const TARGET = Number(process.env.TARGET || 19504), PORT = Number(process.env.PORT || 19505);
const log = fs.createWriteStream(process.env.LOG || "proxy.log", { flags: "a" });
const bytesPerSecond = Number(process.env.RATE || 0) / 8;
let nextSlot = 0, active = 0;

http.createServer((req, res) => {
  const started = Date.now(), file = req.url.startsWith("/files/");
  if (file) active++;
  const upstream = http.request({ host: "127.0.0.1", port: TARGET, path: req.url, method: req.method, headers: req.headers }, reply => {
    res.writeHead(reply.statusCode, reply.headers);
    let bytes = 0, finished = false;
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        bytes += chunk.length;
        if (!file || !bytesPerSecond) return done(null, chunk);
        nextSlot = Math.max(nextSlot, Date.now()) + (chunk.length * 1000) / bytesPerSecond;
        sleep(Math.max(0, nextSlot - Date.now())).then(() => done(null, chunk));
      },
    });
    const finish = outcome => {
      if (finished) return;
      finished = true;
      if (file) active--;
      if (file || req.url.includes("artwork"))
        log.write(`${[started, Date.now(), reply.statusCode, bytes, outcome, req.headers.range || "-", active, req.url].join(" ")}\n`);
    };
    res.on("finish", () => finish("ok"));
    res.on("close", () => finish("cut"));
    reply.pipe(meter).pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(upstream);
  res.on("close", () => upstream.destroy());
}).listen(PORT, "127.0.0.1");
