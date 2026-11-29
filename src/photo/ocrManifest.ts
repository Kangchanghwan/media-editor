export type OcrLang = 'ko' | 'en'

/** 받는 파일들 (바이트는 빌드 시점의 실제 크기 기준 근사) */
export const OCR_FILES = {
  det: { url: '/models/ocr/PP-OCRv5_mobile_det.tar', name: 'PP-OCRv5_mobile_det', bytes: 4829696 },
  rec: {
    ko: { url: '/models/ocr/korean_PP-OCRv5_mobile_rec.tar', name: 'korean_PP-OCRv5_mobile_rec', bytes: 13517312 },
    en: { url: '/models/ocr/en_PP-OCRv5_mobile_rec.tar', name: 'en_PP-OCRv5_mobile_rec', bytes: 7854592 },
  },
  ortWasm: { bytes: 14848852 },
  opencvJs: { bytes: 10295048 },
}

export function ocrDownloadBytes(lang: OcrLang): number {
  return OCR_FILES.det.bytes + OCR_FILES.rec[lang].bytes + OCR_FILES.ortWasm.bytes + OCR_FILES.opencvJs.bytes
}
export function ocrDownloadMB(lang: OcrLang): number {
  return Math.round(ocrDownloadBytes(lang) / 1e6)
}
