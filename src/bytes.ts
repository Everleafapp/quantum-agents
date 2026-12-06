/** Lower-case 0x hex of some bytes. */
export const bytesHex = (b: Uint8Array): `0x${string}` => ("0x" + Buffer.from(b).toString("hex")) as `0x${string}`;
