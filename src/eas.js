import { createPublicClient, decodeEventLog, encodeAbiParameters, encodeFunctionData, encodePacked, http, keccak256, parseAbi, stringToHex, zeroAddress, zeroHash } from 'viem';
import { sepolia } from 'viem/chains';

export const EAS = '0xC2679fBD37d54388Ce493F1DB75320D236e1815e';
export const REGISTRY = '0x0a7E2Ff54e76B8E6659aedc9103FB21c038050D0';
export const chainHex = '0xaa36a7';
const schemas = {
  review: 'bytes32 atlasVivoReviewV1',
  badge: 'bytes32 atlasVivoBadgeConsentV1',
};
const registryAbi = parseAbi([
  'function register(string schema, address resolver, bool revocable) returns (bytes32)',
  'function getSchema(bytes32 uid) view returns ((bytes32 uid, address resolver, bool revocable, string schema))',
]);
const abi = parseAbi([
  'function attest((bytes32 schema, (address recipient, uint64 expirationTime, bool revocable, bytes32 refUID, bytes data, uint256 value) data) request) payable returns (bytes32)',
  'function revoke((bytes32 schema, (bytes32 uid, uint256 value) data) request) payable',
  'function getAttestation(bytes32 uid) view returns ((bytes32 uid, bytes32 schema, uint64 time, uint64 expirationTime, uint64 revocationTime, bytes32 refUID, address recipient, address attester, bool revocable, bytes data))',
  'event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schema)',
]);

export const schemaUID = key => keccak256(encodePacked(['string','address','bool'], [schemas[key],zeroAddress,true]));
export const proofData = (key, id) => encodeAbiParameters([{type:'bytes32'}], [keccak256(stringToHex('atlas-vivo/' + key + '/v1/' + id))]);
export const rpc = url => createPublicClient({chain: sepolia, transport: http(url || 'https://ethereum-sepolia-rpc.publicnode.com', {timeout: 6000, retryCount: 0})});
export function registration(key) {
  return {to: REGISTRY, data: encodeFunctionData({abi:registryAbi, functionName:'register', args:[schemas[key],zeroAddress,true]})};
}
export async function isRegistered(client,key) {
  const record = await client.readContract({address:REGISTRY, abi:registryAbi,functionName:'getSchema',args:[schemaUID(key)]});
  return record.schema === schemas[key] && record.resolver === zeroAddress && record.revocable === true;
}
export function attestation(key, recipient, id) {
  return {to:EAS, data:encodeFunctionData({abi,functionName:'attest',args:[{schema:schemaUID(key),
    data:{recipient,expirationTime:0n,revocable:true,refUID:zeroHash,data:proofData(key,id),value:0n}}]})};
}
export function revocation(key, uid) {
  return {to:EAS, data:encodeFunctionData({abi,functionName:'revoke',args:[{schema:schemaUID(key),data:{uid,value:0n}}]})};
}
export async function verifyAttestation(client, hash, key, signer, recipient, id) {
  const receipt = await client.getTransactionReceipt({hash});
  if (receipt.status !== 'success' || receipt.from.toLowerCase() !== signer) return null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== EAS.toLowerCase()) continue;
    let event;
    try { event = decodeEventLog({abi, eventName:'Attested',topics:log.topics,data:log.data}); } catch { continue; }
    const a = await client.readContract({address:EAS,abi,functionName:'getAttestation',args:[event.args.uid]});
    if (a.uid === event.args.uid && a.schema === schemaUID(key) && a.attester.toLowerCase() === signer &&
        a.recipient.toLowerCase() === recipient && a.data === proofData(key,id) &&
        a.refUID === zeroHash && a.expirationTime === 0n && a.revocable && a.revocationTime === 0n) return a.uid;
  }
  return null;
}
export async function isRevoked(client, uid, key, signer, recipient, id) {
  const a = await client.readContract({address:EAS,abi,functionName:'getAttestation',args:[uid]});
  return a.uid === uid && a.schema === schemaUID(key) && a.attester.toLowerCase() === signer &&
    a.recipient.toLowerCase() === recipient && a.data === proofData(key,id) && a.revocationTime > 0n;
}
