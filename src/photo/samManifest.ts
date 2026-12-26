/** SAM 2.1 Hiera Tiny (Apache-2.0, onnx-community 변환본 q4f16). 이 사이트가 직접 호스팅한다.
 *  Cloudflare Pages 는 파일 하나가 25MiB 를 넘을 수 없어 인코더 가중치를 두 조각으로 나눴다 (이어 붙이면 원본과 같다) */
const B = '/models/sam/'
const E = 'vision_encoder_q4f16.onnx', D = 'prompt_encoder_mask_decoder_q4f16.onnx'
export const SAM = {
  encoder: { graph: { url: B + E, bytes: 327108 }, dataName: E + '_data', data: [{ url: `${B}${E}_data.0`, bytes: 20000000 }, { url: `${B}${E}_data.1`, bytes: 8532736 }] },
  decoder: { graph: { url: B + D, bytes: 243598 }, dataName: D + '_data', data: [{ url: `${B}${D}_data`, bytes: 4563968 }] },
}
/** 실행 엔진(ONNX Runtime WebGPU wasm, 28.7MB)을 gzip 으로 줄인 파일. 빌드할 때 vite.config.ts 가 만든다 */
export const ORT_WASM_BYTES = 7_100_000
export const samParts = [SAM.encoder.graph, ...SAM.encoder.data, SAM.decoder.graph, ...SAM.decoder.data]
export const SAM_DOWNLOAD_MB = Math.round((samParts.reduce((a, p) => a + p.bytes, 0) + ORT_WASM_BYTES) / 1e6)
