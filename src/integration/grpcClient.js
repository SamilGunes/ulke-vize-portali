// ENTEGRASYON KATMANI - gRPC istemcisi (log servisine "fire-and-forget" mesaj)
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const ADDR = process.env.GRPC_ADDR || 'localhost:50051';
const def = protoLoader.loadSync(path.join(__dirname, '..', '..', 'proto', 'log.proto'), {
  keepCase: true,
  longs: Number,
});
const proto = grpc.loadPackageDefinition(def).logservice;
const client = new proto.LogService(ADDR, grpc.credentials.createInsecure());

/** Log yazar; hata olursa ana akisi bozmaz. */
function writeLog(action, detail) {
  return new Promise((resolve) => {
    client.WriteLog({ action, detail, timestamp: new Date().toISOString() }, { deadline: Date.now() + 2000 }, (err, reply) => {
      if (err) {
        console.error('[gRPC-client] log yazilamadi:', err.message);
        return resolve(null);
      }
      resolve(reply);
    });
  });
}

function getStats() {
  return new Promise((resolve, reject) => {
    client.GetStats({}, { deadline: Date.now() + 2000 }, (err, reply) => (err ? reject(err) : resolve(reply)));
  });
}

module.exports = { writeLog, getStats };
