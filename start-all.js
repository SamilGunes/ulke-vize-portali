// Tum servisleri (SOAP, gRPC, ana REST API) tek komutla baslatir.
const { start: startSoap } = require('./src/components/visaSoapService');
const { start: startGrpc } = require('./src/components/logGrpcService');
startSoap();
startGrpc();
setTimeout(() => require('./src/service/server'), 500);
