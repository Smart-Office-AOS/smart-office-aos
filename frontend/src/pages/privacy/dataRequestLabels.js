// KVKK talep türleri ve açıklamaları (issue #146, K24).
export const DATA_REQUEST_TYPES = [
  { value: 'ACCESS', label: 'Erişim', hint: 'Hakkınızda tutulan verilerin bir kopyası (JSON dosyası).' },
  { value: 'RECTIFICATION', label: 'Düzeltme', hint: 'Yanlış ya da eksik bir bilginin düzeltilmesi.' },
  { value: 'ERASURE', label: 'Silme', hint: 'Verilerin anonimleştirilmesi. Yasal zorunluluk gereği denetim kayıtları kalır.' },
]

export const dataRequestTypeLabel = (type) => DATA_REQUEST_TYPES.find((item) => item.value === type)?.label ?? type

export const exportFileName = (request) => `kvkk-veri-dokumu-${request.id.slice(0, 8)}.json`
