export const SPEECH_MODELS = {
  bn: { repo: 'indic-tiny-tts-bengali', revision: '7e1ca2947179f676e964de3dc9ff484c6948f71a', hashes: {
    text_encoder: 'd045dfbf357db187f92cb8c231610f0d5e04134f3a5202dfc540e093405f20f6',
    flow_decoder: '1e29b324d5ee35945b22932184f8e44ab4de8bd656e2528749602ac071e505cf'
  } },
  en: { repo: 'indic-tiny-tts-english', revision: 'c2b1dd7607a2198483a7373a4d861e6663cc1c7c', hashes: {
    text_encoder: 'e2e6f4cac08a0b4f8a39e4306df42066930b90fbce27a70453aaa68f91c74873',
    flow_decoder: '5b6a911751f8dfd8e01feb05ae281c4bfde7cb6df2e90ae7870b3685dc582d05'
  } }
} as const
export type SpeechLanguage = keyof typeof SPEECH_MODELS
export type SpeechGraph = 'text_encoder' | 'flow_decoder' | 'vocoder'

export function speechGraph(language: SpeechLanguage, graph: SpeechGraph) {
  // The vocoder is byte-for-byte identical for both languages. Download it only once.
  const model = SPEECH_MODELS[graph === 'vocoder' ? 'bn' : language]
  return {
    path: `sulabhkatiyar/${model.repo}/resolve/${model.revision}/onnx/${graph}.onnx`,
    sha256: graph === 'vocoder' ? '44d36238a761750447038895ab194e2378f6f4ba2c2d089a4766fa52810ef353' : model.hashes[graph]
  }
}

export const SPEECH_GRAPH_PATHS = new Set(
  (['bn', 'en'] as const).flatMap((language) =>
    (['text_encoder', 'flow_decoder', 'vocoder'] as const).map((graph) => speechGraph(language, graph).path))
)
