// BILESEN KATMANI - SOAP "Vize Onay Servisi" (konsolosluk legacy sistemi simulasyonu)
const http = require('http');
const fs = require('fs');
const path = require('path');
const soap = require('soap');

const PORT = process.env.SOAP_PORT || 8001;
const wsdl = fs.readFileSync(path.join(__dirname, 'visa.wsdl'), 'utf8');

// Hayali karar kurali: pasaport numarasinin rakamlari toplamı cift ise ONAY.
function decide(passportNo) {
  const sum = [...passportNo].reduce((a, ch) => a + (/\d/.test(ch) ? Number(ch) : 0), 0);
  return sum % 2 === 0;
}

const service = {
  VisaService: {
    VisaPort: {
      CheckVisa(args) {
        const passportNo = String(args.passportNo || '');
        const country = String(args.country || '');
        const approved = decide(passportNo);
        return {
          status: approved ? 'ONAYLANDI' : 'REDDEDILDI',
          message: approved
            ? `${country} icin vize basvurusu onaylandi.`
            : `${country} icin vize basvurusu reddedildi.`,
        };
      },
    },
  },
};

function start() {
  const server = http.createServer((req, res) => {
    res.statusCode = 404;
    res.end('Not found');
  });
  server.listen(PORT, () => {
    console.log(`[SOAP] Vize servisi: http://localhost:${PORT}/visa?wsdl`);
  });
  soap.listen(server, '/visa', service, wsdl);
  return server;
}

if (require.main === module) start();
module.exports = { start, decide };
