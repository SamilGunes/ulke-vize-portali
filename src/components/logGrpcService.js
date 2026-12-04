// BILESEN KATMANI - gRPC "Istatistik ve Log" mikroservisi
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const db = require('../data/db');

const PORT = process.env.GRPC_PORT || 50051;
const def = protoLoader.loadSync(path.join(__dirname, '..', '..', 'proto', 'log.proto'), {
  keepCase: true,
  longs: Number,
});
const proto = grpc.loadPackageDefinition(def).logservice;

function start() {
  const server = new grpc.Server();
  server.addService(proto.LogService.service, {
    WriteLog(call, cb) {
      const { action, detail, timestamp } = call.request;
      const id = db.addLog(action, detail, timestamp);
      console.log(`[gRPC] LOG #${id} ${action} ${detail}`);
      cb(null, { ok: true, id });
    },
    GetStats(_call, cb) {
      cb(null, db.stats());
    },
  });
  server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
    if (err) throw err;
    console.log(`[gRPC] Log servisi: localhost:${PORT}`);
  });
  return server;
}

if (require.main === module) start();
module.exports = { start };
