// Helper puro para copiar números de cuenta: solo dígitos, sin letras ni separadores.
export function extractAccountDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}
