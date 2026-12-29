import english from './locales/api.en.json' with {type:'json'};

const prefixes=['Campo inválido: ','Número inválido: ','Valor fora do intervalo: '];

export function requestLanguage(request) {
  const choice=new URL(request.url).searchParams.get('lang') || request.headers.get('x-atlas-language');
  return choice==='en'?'en':'pt-BR';
}

export function translated(language,message) {
  if (language!=='en') return message;
  const exact=Object.hasOwn(english,message)?english[message]:null;
  if (exact) return exact;
  const prefix=prefixes.find(key=>message.startsWith(key));
  return prefix?english[prefix]+message.slice(prefix.length):message;
}

export function exportRecord(language,record) {
  if (language!=='en') return record;
  return {...record,samplingProtocol:translated(language,record.samplingProtocol),
    informationWithheld:translated(language,record.informationWithheld),
    dataGeneralizations:translated(language,record.dataGeneralizations)};
}
