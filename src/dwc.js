export const fields = [
  'occurrenceID', 'basisOfRecord', 'eventDate', 'scientificName', 'vernacularName',
  'occurrenceStatus', 'individualCount', 'countryCode', 'stateProvince', 'locality',
  'decimalLatitude', 'decimalLongitude', 'geodeticDatum', 'coordinateUncertaintyInMeters',
  'samplingProtocol', 'occurrenceRemarks', 'associatedMedia', 'informationWithheld',
  'dataGeneralizations', 'modified', 'license',
];

export class InputError extends Error {}
const assert = (valid, message) => { if (!valid) throw new InputError(message); };
const value = (data, key, limit) => {
  const text = data[key] ?? '';
  assert(typeof text === 'string' && text.length <= limit, 'Campo inválido: ' + key);
  return text.trim();
};
const numeric = (data, key, min, max) => {
  const text = data[key];
  if (text === '' || text == null) return null;
  assert(['number','string'].includes(typeof text) && /^-?\d+(?:\.\d+)?$/.test(String(text)), 'Número inválido: ' + key);
  const number = Number(text);
  assert(number >= min && number <= max, 'Valor fora do intervalo: ' + key);
  return number;
};

export function normalize(data, currentDay) {
  const eventDate = value(data, 'eventDate', 10);
  const day = new Date(eventDate);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(eventDate) && Number.isFinite(+day)
    && day.toISOString().slice(0, 10) === eventDate && eventDate <= currentDay, 'Informe uma data de observação válida.');
  const scientificName = value(data, 'scientificName', 160);
  const vernacularName = value(data, 'vernacularName', 160);
  assert(scientificName || vernacularName, 'Informe um nome científico ou popular.');
  const countryCode = value(data, 'countryCode', 2).toUpperCase();
  assert(/^[A-Z]{2}$/.test(countryCode), 'Informe o código de país com duas letras.');
  const decimalLatitude = numeric(data, 'decimalLatitude', -90, 90);
  const decimalLongitude = numeric(data, 'decimalLongitude', -180, 180);
  const coordinateUncertaintyInMeters = numeric(data, 'coordinateUncertaintyInMeters', 1, 20000000);
  assert((decimalLatitude === null) === (decimalLongitude === null), 'Informe as duas coordenadas ou deixe ambas em branco.');
  assert(decimalLatitude === null || coordinateUncertaintyInMeters !== null, 'Informe a incerteza da localização em metros.');
  assert(decimalLatitude !== null || coordinateUncertaintyInMeters === null, 'Informe coordenadas para registrar a incerteza.');
  const individualCount = numeric(data, 'individualCount', 1, 10000000);
  assert(individualCount === null || Number.isInteger(individualCount), 'A quantidade deve ser um número inteiro.');
  const associatedMedia = value(data, 'associatedMedia', 700);
  if (associatedMedia) {
    let url;
    try { url = new URL(associatedMedia); } catch {}
    assert(url?.protocol === 'https:' && !url.username && !url.password, 'O link da evidência deve usar HTTPS.');
  }
  assert(data.consent === true, 'Confirme a autorização de publicação dos dados selecionados.');
  return {
    basisOfRecord: 'HumanObservation', occurrenceStatus: 'present', eventDate,
    scientificName, vernacularName, individualCount, countryCode,
    stateProvince: value(data, 'stateProvince', 100), locality: value(data, 'locality', 150),
    decimalLatitude, decimalLongitude, coordinateUncertaintyInMeters,
    geodeticDatum: decimalLatitude === null ? '' : 'WGS84',
    samplingProtocol: value(data, 'samplingProtocol', 100) || 'Observação oportunística',
    occurrenceRemarks: value(data, 'occurrenceRemarks', 1200), associatedMedia,
    sensitive: data.sensitive !== false, consent: true,
    license: 'https://creativecommons.org/licenses/by/4.0/',
  };
}

export function publicRecord(row, burinCell) {
  const d = JSON.parse(row.data);
  const cell = !d.sensitive && d.decimalLatitude !== null ? burinCell(d.decimalLongitude,d.decimalLatitude) : null;
  return {
    occurrenceID: 'urn:uuid:' + row.id, basisOfRecord: d.basisOfRecord,
    eventDate: d.sensitive ? d.eventDate.slice(0,7) : d.eventDate,
    scientificName: d.scientificName, vernacularName: d.vernacularName,
    occurrenceStatus: d.occurrenceStatus, individualCount: d.individualCount, countryCode: d.countryCode,
    stateProvince: d.sensitive ? '' : d.stateProvince, locality: '',
    decimalLatitude: '', decimalLongitude: '', geodeticDatum: '', coordinateUncertaintyInMeters: '',
    samplingProtocol: d.samplingProtocol === 'Observação oportunística' ? d.samplingProtocol : '',
    occurrenceRemarks: '', associatedMedia: '',
    informationWithheld: d.sensitive ? 'Localização e dia exatos, autoria, notas e evidências restritos.' : 'Coordenadas exatas, autoria, notas e evidências restritos.',
    dataGeneralizations: d.sensitive ? 'Data reduzida ao mês; somente o país é publicado.' : 'Exportação Darwin Core sem coordenadas exatas.',
    modified: row.updated, license: d.license, cell: cell || null, easUID: row.eas_uid || null,
  };
}

export function csv(records) {
  const encode = value => {
    let text = String(value ?? '');
    if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [fields.join(','), ...records.map(row => fields.map(key => encode(row[key])).join(','))].join('\r\n') + '\r\n';
}
