import { roundMoney } from '@/core/sales/pricing';

// Esperados por método: fondo inicial + Σ pagos de ventas PAID (VOIDED excluidas).
export function expectedTotalsFromSales(openingCash, sales) {
  let cash = Number(openingCash ?? 0);
  let card = 0;
  let trans = 0;
  for (const s of sales) {
    if (s.payments?.length) {
      for (const p of s.payments) {
        if (p.method === 'CASH') cash += Number(p.amount);
        else if (p.method === 'CARD') card += Number(p.amount);
        else if (p.method === 'TRANSFER') trans += Number(p.amount);
      }
    } else if (s.paymentType === 'CASH') cash += Number(s.totalAmount);
    else if (s.paymentType === 'CARD') card += Number(s.totalAmount);
    else if (s.paymentType === 'TRANSFER') trans += Number(s.totalAmount);
  }
  return {
    expectedCash: roundMoney(cash),
    expectedCard: roundMoney(card),
    expectedTrans: roundMoney(trans),
  };
}
