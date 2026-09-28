declare module 'qrcode' {
  export function toDataURL(
    value: string,
    options?: { margin?: number },
  ): Promise<string>;
  const QRCode: { toDataURL: typeof toDataURL };
  export default QRCode;
}