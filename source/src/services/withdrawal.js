import {getRow, getRows, run} from '../database.js';

const labels={
  en:['Withdraw from contract here','I withdraw from the contract for all items in this order.','Confirm withdrawal','Withdrawal received','Download receipt','Open your order to review and confirm your withdrawal. Guests can use their private order code.','Your notice has been recorded. The store will review the return and any refund separately.','Received at','Withdrawal notices','Save your receipt here. Email delivery has not been confirmed.','Your receipt was accepted by the email service.'],
  nl:['Hier de overeenkomst herroepen','Ik herroep de overeenkomst voor alle artikelen in deze bestelling.','Herroeping bevestigen','Herroeping ontvangen','Ontvangstbewijs downloaden','Open je bestelling om je herroeping te controleren en te bevestigen. Als gast kun je je persoonlijke bestelcode gebruiken.','Je herroeping is geregistreerd. De winkel behandelt de retour en een eventuele terugbetaling afzonderlijk.','Ontvangen op','Herroepingen','Bewaar hier je ontvangstbewijs. De e-mailverzending is niet bevestigd.','De maildienst heeft je ontvangstbewijs aanvaard.'],
  fr:['Se rétracter du contrat ici','Je me rétracte du contrat pour tous les articles de cette commande.','Confirmer la rétractation','Rétractation reçue','Télécharger le reçu','Ouvrez votre commande pour vérifier et confirmer votre rétractation. Les invités peuvent utiliser leur code de commande privé.','Votre demande a été enregistrée. La boutique traitera le retour et le remboursement éventuel séparément.','Reçu le','Rétractations','Enregistrez votre reçu ici. L’envoi par e-mail n’a pas été confirmé.','Le service de messagerie a accepté votre reçu.'],
  ar:['انسحب من العقد هنا','أنسحب من العقد لجميع المنتجات في هذا الطلب.','تأكيد الانسحاب','تم استلام إشعار الانسحاب','تنزيل الإيصال','افتح طلبك لمراجعة الانسحاب وتأكيده. يمكن للضيف استخدام رمز الطلب الخاص به.','سُجّل إشعارك. سيعالج المتجر الإرجاع وأي استرداد مالي بشكل منفصل.','وقت الاستلام','إشعارات الانسحاب','احفظ الإيصال هنا. لم يتم تأكيد الإرسال بالبريد الإلكتروني.','قبلت خدمة البريد الإلكتروني إيصالك.'],
  ckb:['لێرە لە گرێبەستەکە پاشگەز ببەوە','لە گرێبەستی کڕینی هەموو کاڵاکانی ئەم داواکارییە پاشگەز دەبمەوە.','پشتڕاستکردنەوەی پاشگەزبوونەوە','ئاگاداریی پاشگەزبوونەوە وەرگیرا','داگرتنی پسووڵە','داواکارییەکەت بکەرەوە بۆ پشکنین و پشتڕاستکردنەوە. میوان دەتوانێت کۆدی تایبەتی داواکاری بەکاربهێنێت.','ئاگادارییەکەت تۆمار کرا. فرۆشگا گەڕاندنەوەی کاڵا و پارە بە جیا بەدوادا دەچێت.','کاتی وەرگرتن','پاشگەزبوونەوەکان','پسووڵەکەت لێرە هەڵبگرە. ناردن بە ئیمەیڵ پشتڕاست نەکراوەتەوە.','خزمەتگوزاریی ئیمەیڵ پسووڵەکەی وەرگرت.'],
  kmr:['ل ڤێرێ ژ گرێبەستێ پاشڤە بچە','ئەز ژ گرێبەستا کڕینا هەمی کاڵایێن ڤێ داخازێ پاشڤە دچم.','پشتراستکرنا پاشڤەچوونێ','ئاگەهداریا پاشڤەچوونێ هاتە وەرگرتن','داگرتنا پسوولێ','داخازا خۆ ڤەکە بۆ پشکنین و پشتراستکرنێ. میڤان دشێت کودێ تایبەت یێ داخازێ بکاربینیت.','ئاگەهداریا تە هاتە تۆمارکرن. فرۆشگەه ڤەگەڕاندنا کاڵای و پارەی ژێک جودا دپشکنیت.','دەمێ وەرگرتنێ','پاشڤەچوون','پسوولا خۆ ل ڤێرێ هەلگرە. هنارتنا ئیمەیلی نەهاتیە پشتراستکرن.','خزمەتگوزاریا ئیمەیلی پسوولا تە وەرگرت.']
};
export function withdrawalCopy(locale){
  const [start,statement,confirm,received,download,instructions,next,time,queue,unknown,accepted]=labels[locale]||labels.en;
  return {start,statement,confirm,received,download,instructions,next,time,queue,unknown,accepted};
}
export function withdrawalReceipt(row){
  const t=withdrawalCopy(row.locale);
  return [t.received+' #'+row.order_id,row.statement_text,t.time+' '+row.received_at].join('\n');
}
export function getWithdrawal(id){
  return getRow('SELECT order_id,received_at,locale,statement_text FROM order_withdrawals WHERE order_id=?',[id]);
}
export function listWithdrawals(offset){
  return getRows('SELECT order_id,received_at,locale,statement_text FROM order_withdrawals ORDER BY received_at DESC,order_id DESC LIMIT 26 OFFSET ?',[offset]);
}

// Store a single immutable notice. The order remains the source of the
// customer's identity. A notice never initiates a payment, refund or restock.
export async function recordWithdrawal(orderId,locale){
  if(!Number.isSafeInteger(orderId)||orderId<1||!Object.hasOwn(labels,locale))throw new Error('INVALID_WITHDRAWAL');
  const statement=withdrawalCopy(locale).statement;
  const r=await run('INSERT INTO order_withdrawals(order_id,received_at,locale,statement_text) VALUES(?,?,?,?) ON CONFLICT(order_id) DO NOTHING',
    [orderId,new Date().toISOString(),locale,statement]);
  return r.changes===1;
}
