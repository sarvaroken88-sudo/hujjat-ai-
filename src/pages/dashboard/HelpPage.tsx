export function HelpPage() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Yordam markazi
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Platformadan samarali foydalanish bo‘yicha qisqa qo‘llanma.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Tezkor qo‘llanma
        </h2>
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>«Hujjat yuklash» bo‘limiga o‘ting va PDF, DOCX, JPG, PNG yoki TXT fayl tanlang (yoki matnni joylashtiring).</li>
          <li>Standart yoki Chuqur tahlil rejimini tanlab, «Tahlilni boshlash» tugmasini bosing.</li>
          <li>Tayyor hisobotda umumiy xulosa, xavfli bandlar, jarima va muddatlarni ko‘rib chiqing.</li>
          <li>Savollaringiz bo‘lsa, «AI bilan suhbat» bo‘limida hujjat mazmuni bo‘yicha aniqlashtiring.</li>
          <li>Kerakli tahlilni «Saqlash» orqali belgilang yoki «Chop etish» tugmasi bilan PDF sifatida saqlang.</li>
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Yuridik ogohlantirish
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Hujjat AI yuridik xulosa yoki advokat maslahati o‘rnini bosmaydi. Platforma hujjat
          mazmunini sodda o‘zbek tilida tushunish va e’tibor talab qiluvchi bandlarni tez ajratishga
          mo‘ljallangan. Muhim qarorlar va nizoli holatlarda malakali yuristga murojaat qiling.
        </p>
      </section>
    </div>
  );
}
