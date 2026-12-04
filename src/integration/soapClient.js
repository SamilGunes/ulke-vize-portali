// ENTEGRASYON KATMANI - SOAP istemcisi (REST dunyasindan SOAP/XML dunyasina kopru)
const soap = require('soap');

const URL = process.env.SOAP_URL || 'http://localhost:8001/visa?wsdl';
let clientPromise;

function getClient() {
  if (!clientPromise) {
    clientPromise = soap.createClientAsync(URL).catch((e) => {
      clientPromise = null; // bir sonraki cagrida tekrar dene
      throw e;
    });
  }
  return clientPromise;
}

async function checkVisa(passportNo, country) {
  const client = await getClient();
  const [result, rawResponse, , rawRequest] = await client.CheckVisaAsync({ passportNo, country });
  return { ...result, xmlRequest: rawRequest, xmlResponse: rawResponse };
}

module.exports = { checkVisa };
