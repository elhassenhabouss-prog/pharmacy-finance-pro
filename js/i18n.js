// Arabic / French dictionaries and locale-aware formatting.

import { parseISO } from './core/dates.js';

const ar = {
  'app.name': 'محاسب الصيدلية',
  'app.short': 'المحاسب',
  'nav.home': 'الرئيسية', 'nav.ledger': 'السجل', 'nav.entry': 'تسجيل', 'nav.banks': 'البنوك', 'nav.more': 'المزيد',
  'nav.analytics': 'التحليلات', 'nav.reports': 'التقارير', 'nav.staff': 'العمال', 'nav.partners': 'الشركاء', 'nav.settings': 'الإعدادات',
  'nav.daily': 'اليومي', 'nav.accounts': 'الحسابات', 'nav.insight': 'التحليل',

  'f.current': 'الموجود الآن', 'f.previous': 'الموجود بالأمس', 'f.previousShort': 'الموجود السابق', 'f.expenses': 'المصاريف', 'f.result': 'نتيجة المبيعات',
  'f.resultToday': 'نتيجة مبيعات اليوم', 'f.equation': 'الموجود الآن + المصاريف − الموجود بالأمس',
  'f.notes': 'ملاحظات', 'f.date': 'التاريخ', 'f.amount': 'المبلغ', 'f.title': 'البيان', 'f.note': 'ملاحظة', 'f.name': 'الاسم', 'f.role': 'الوظيفة',
  'f.salary': 'الراتب الشهري', 'f.phone': 'الهاتف', 'f.type': 'النوع', 'f.month': 'الشهر', 'f.share': 'نسبة الشراكة %', 'f.color': 'اللون',
  'f.nameAr': 'الاسم بالعربية', 'f.nameFr': 'الاسم بالفرنسية', 'f.opening': 'الرصيد الافتتاحي (اختياري)', 'f.startMonth': 'بداية العمل',

  'home.status.done': 'العملية مسجّلة', 'home.status.pending': 'لم تُسجَّل عملية اليوم', 'home.status.lastWas': 'آخر تسجيل: {date}',
  'home.record': 'سجّل عملية اليوم', 'home.edit': 'تعديل العملية', 'home.cashbox': 'الصندوق',
  'home.vsPrev': 'مقارنة بـ {date}', 'home.vsAvg': 'متوسط 30 يومًا', 'home.trend': 'تطور المبيعات', 'home.days14': 'آخر 14 تسجيلًا',
  'home.banks': 'التطبيقات البنكية', 'home.banksNote': 'خارج الصندوق · لا تدخل في نتيجة اليوم', 'home.thisMonth': 'هذا الشهر',
  'home.recent': 'أحدث العمليات', 'home.seeAll': 'عرض الكل', 'home.empty.title': 'ابدأ أول يوم محاسبي',
  'home.empty.body': 'سجّل الموجود في الصندوق والمصاريف، وسيحسب التطبيق نتيجة المبيعات مباشرة. أو استورد نسختك الاحتياطية من الإصدار السابق.',
  'home.empty.import': 'استيراد نسخة احتياطية', 'home.lastResult': 'آخر نتيجة مسجّلة', 'home.todayResult': 'نتيجة اليوم',
  'home.bankToday': 'اليوم', 'home.addBank': 'تسجيل حركة بنكية', 'home.noBank': 'لا توجد حركات هذا الشهر',

  'entry.new': 'عملية يومية جديدة', 'entry.edit': 'تعديل عملية', 'entry.fromRecord': 'من سجل {date}', 'entry.prevDiffers': 'الموجود المسجل في {date}: {amount}', 'entry.usePrev': 'استخدامه', 'entry.noPrev': 'لا يوجد يوم سابق، أدخل المبلغ يدويًا',
  'entry.addExpense': 'إضافة مصروف', 'entry.expenseTitle': 'بيان المصروف', 'entry.quick': 'اختصارات', 'entry.review': 'مراجعة العملية',
  'entry.confirm': 'اعتماد وحفظ', 'entry.back': 'رجوع للتعديل', 'entry.saved': 'تم حفظ عملية {date}', 'entry.updated': 'تم تحديث عملية {date}',
  'entry.existsTitle': 'هذا اليوم مسجّل مسبقًا', 'entry.existsBody': 'لعملية {date} نتيجة {amount}. هل تريد تعديلها بدل إنشاء سجل مكرر؟',
  'entry.openExisting': 'فتح العملية للتعديل', 'entry.exprHint': 'يمكنك كتابة 2700+700', 'entry.unlock': 'تعديل', 'entry.reviewTitle': 'راجع قبل الاعتماد',
  'entry.propagate': 'تحديث «الموجود بالأمس» لليوم التالي ({date}) ليبقى التسلسل سليمًا', 'entry.history': 'سجل التعديلات',
  'entry.noExpenses': 'لا مصاريف', 'entry.discardTitle': 'تجاهل التغييرات؟', 'entry.discardBody': 'لم تُحفظ العملية بعد.', 'entry.discard': 'تجاهل',
  'entry.fixErrors': 'صحّح الحقول المظلّلة أولًا',

  'warn.negativeResult': 'النتيجة سالبة. تأكد من الموجود الآن والمصاريف.',
  'warn.zeroResult': 'النتيجة صفر.',
  'warn.chainMismatch': 'الموجود بالأمس لا يطابق الموجود المسجل يوم {date} ({amount}).',
  'warn.gap': 'توجد {days} أيام غير مسجلة بعد {date}.',
  'warn.unusual': 'النتيجة بعيدة جدًا عن المتوسط ({avg}).',

  'err.required': 'هذا الحقل مطلوب', 'err.number': 'أدخل رقمًا صحيحًا', 'err.comma': 'الفاصلة (,) تفصل الآلاف. للكسور استعمل النقطة (.)', 'err.negative': 'لا يمكن أن يكون المبلغ سالبًا',
  'err.tooLarge': 'المبلغ كبير جدًا', 'err.decimals': 'رقمان عشريان كحد أقصى', 'err.date': 'تاريخ غير صالح',
  'err.futureDate': 'لا يمكن تسجيل يوم في المستقبل', 'err.duplicateDay': 'هذا اليوم مسجّل مسبقًا', 'err.zeroExpense': 'مبلغ المصروف لا يكون صفرًا',
  'err.tooLong': 'النص طويل جدًا', 'err.generic': 'حدث خطأ غير متوقع', 'err.storage': 'تعذّر الحفظ في ذاكرة الجهاز',

  'ledger.title': 'السجل المحاسبي', 'ledger.search': 'انتقال إلى تاريخ', 'ledger.days': '{n#day}', 'ledger.avg': 'المتوسط',
  'ledger.empty': 'لا توجد عمليات في هذه الفترة', 'ledger.export': 'تصدير', 'ledger.notFound': 'لا توجد عملية بتاريخ {date}',
  'ledger.delete': 'حذف العملية', 'ledger.deleteTitle': 'حذف عملية {date}؟', 'ledger.deleteBody': 'سيُحذف هذا اليوم نهائيًا من السجل. يُنصح بتصدير نسخة احتياطية أولًا.',
  'ledger.deleted': 'تم حذف العملية', 'ledger.compare': 'المقارنات', 'ledger.vsPrevDay': 'اليوم السابق المسجل', 'ledger.vsMonthAvg': 'متوسط الشهر',
  'ledger.vsLastWeek': 'نفس اليوم من الأسبوع الماضي', 'ledger.issues': 'تنبيهات التسلسل', 'ledger.chainIssue': 'لا يطابق يوم {date}',
  'ledger.exportCsv': 'جدول CSV', 'ledger.exportPdf': 'تقرير PDF', 'ledger.exportJson': 'نسخة JSON',

  'period.today': 'اليوم', 'period.week': 'هذا الأسبوع', 'period.month': 'هذا الشهر', 'period.lastMonth': 'الشهر الماضي', 'period.3m': '3 أشهر',
  'period.year': 'هذه السنة', 'period.all': 'الكل', 'period.custom': 'مخصص', 'period.from': 'من', 'period.to': 'إلى',
  'g.day': 'يومي', 'g.week': 'أسبوعي', 'g.month': 'شهري', 'g.year': 'سنوي',

  'banks.title': 'التطبيقات البنكية', 'banks.subtitle': 'مقبوضات التطبيقات منفصلة عن الصندوق ولا تدخل في نتيجة المبيعات اليومية.',
  'banks.record': 'تسجيل حركات اليوم', 'banks.manage': 'إدارة التطبيقات', 'banks.add': 'إضافة تطبيق', 'banks.editApp': 'تعديل التطبيق',
  'banks.in': 'وارد', 'banks.out': 'صادر', 'banks.net': 'الصافي', 'banks.total': 'الإجمالي', 'banks.balance': 'الرصيد', 'banks.share': 'الحصة',
  'banks.entries': 'العمليات', 'banks.lastEntry': 'آخر حركة', 'banks.none': 'لا توجد حركات', 'banks.hidden': 'مخفي', 'banks.hide': 'إخفاء', 'banks.show': 'إظهار',
  'banks.deleteTitle': 'حذف {name}؟', 'banks.deleteBody': 'سيُحذف التطبيق وكل حركاته ({n#entry}). لا يمكن التراجع.', 'banks.saved': 'تم حفظ الحركات',
  'banks.dayEntry': 'حركات يوم', 'banks.existing': 'مسجل: {amount}', 'banks.entryEdit': 'تعديل الحركة', 'banks.moveUp': 'تحريك للأعلى',
  'banks.allApps': 'كل التطبيقات', 'banks.noApps': 'لا توجد تطبيقات. أضف تطبيقًا للبدء.', 'banks.balanceHint': 'يظهر الرصيد عند تحديد رصيد افتتاحي',

  'staff.title': 'حسابات العمال', 'staff.add': 'إضافة عامل', 'staff.edit': 'تعديل العامل', 'staff.addTx': 'عملية جديدة', 'staff.statement': 'كشف الحساب',
  'staff.due': 'المستحق', 'staff.paid': 'المدفوع', 'staff.remaining': 'المتبقي', 'staff.balance': 'الرصيد التراكمي', 'staff.owes': 'مستحق للعامل', 'staff.overpaid': 'مدفوع زيادة',
  'staff.type.payment': 'دفعة راتب', 'staff.type.advance': 'سلفة', 'staff.type.bonus': 'مستحق إضافي', 'staff.type.deduction': 'خصم', 'staff.type.settlement': 'تسوية نقدية',
  'staff.empty': 'لم تُضف أي عامل بعد', 'staff.deleteTitle': 'حذف {name}؟', 'staff.deleteBody': 'سيُحذف العامل وكل عملياته ({n#op}). لا يمكن التراجع.',
  'staff.thisMonth': 'الشهر الحالي', 'staff.inactive': 'غير نشط', 'staff.active': 'نشط', 'staff.search': 'بحث بالاسم', 'staff.totalPayroll': 'كتلة الرواتب الشهرية',
  'staff.allTypes': 'كل الأنواع', 'staff.settleHint': 'التسوية تُسجَّل كمبلغ مدفوع يغلق المتبقي', 'staff.settleFill': 'استعمال المتبقي',

  'partners.title': 'دفتر الشركاء', 'partners.add': 'إضافة شريك', 'partners.edit': 'تعديل الشريك', 'partners.addTx': 'عملية جديدة',
  'partners.type.contribution': 'مساهمة', 'partners.type.profit': 'حصة أرباح', 'partners.type.withdrawal': 'سحب', 'partners.type.adjust': 'تسوية (±)',
  'partners.balance': 'الرصيد', 'partners.credit': 'له', 'partners.debit': 'عليه', 'partners.opening': 'رصيد أول المدة', 'partners.closing': 'رصيد آخر المدة',
  'partners.empty': 'لم تُضف أي شريك بعد', 'partners.noTx': 'لا توجد عمليات في هذه الفترة', 'partners.deleteTitle': 'حذف {name}؟',
  'partners.deleteBody': 'سيُحذف الشريك وكل عملياته ({n#op}). لا يمكن التراجع.', 'partners.adjustHint': 'اكتب مبلغًا سالبًا للخصم، مثل -5000', 'partners.total': 'مجموع أرصدة الشركاء',

  'an.title': 'التحليلات المالية', 'an.sales': 'المبيعات', 'an.expenses': 'المصاريف', 'an.avg': 'المتوسط اليومي', 'an.best': 'أعلى نتيجة', 'an.worst': 'أدنى نتيجة',
  'an.vsPrev': 'مقارنة بالفترة السابقة', 'an.prevPeriod': 'الفترة السابقة', 'an.trend': 'الاتجاه', 'an.trendUp': 'اتجاه صاعد بنحو {v} يوميًا', 'an.trendDown': 'اتجاه هابط بنحو {v} يوميًا',
  'an.trendFlat': 'اتجاه مستقر', 'an.ma': 'متوسط متحرك 7 أيام', 'an.weekday': 'متوسط النتيجة حسب يوم الأسبوع', 'an.topExpenses': 'أكبر بنود المصاريف',
  'an.banks': 'تحليل التطبيقات البنكية', 'an.banksNote': 'مستقل عن نتيجة الصندوق', 'an.empty': 'لا توجد بيانات كافية في هذه الفترة', 'an.days': 'أيام مسجلة',
  'an.median': 'الوسيط', 'an.table': 'عرض كجدول', 'an.chart': 'عرض كرسم', 'an.noPrev': 'لا بيانات للفترة السابقة',

  'rep.title': 'التقارير', 'rep.daily': 'تقرير يومي', 'rep.weekly': 'تقرير أسبوعي', 'rep.monthly': 'تقرير شهري', 'rep.annual': 'تقرير سنوي', 'rep.custom': 'فترة مخصصة', 'rep.s.daily': 'يومي', 'rep.s.weekly': 'أسبوعي', 'rep.s.monthly': 'شهري', 'rep.s.annual': 'سنوي', 'rep.s.custom': 'مخصص',
  'rep.lang': 'لغة التقرير', 'rep.generate': 'معاينة التقرير', 'rep.print': 'حفظ PDF / طباعة', 'rep.close': 'إغلاق المعاينة', 'rep.sections': 'المحتوى',
  'rep.includeBanks': 'التطبيقات البنكية', 'rep.includeExpenses': 'تفاصيل المصاريف', 'rep.generated': 'أُنشئ في {date}', 'rep.period': 'الفترة',
  'rep.summary': 'الملخص', 'rep.details': 'التفاصيل اليومية', 'rep.total': 'الإجمالي', 'rep.page': 'صفحة', 'rep.hint': 'اختر «حفظ بتنسيق PDF» في نافذة الطباعة.',
  'rep.dayOf': 'يوم', 'rep.weekOf': 'الأسبوع الذي يبدأ في', 'rep.monthOf': 'الشهر', 'rep.yearOf': 'السنة', 'rep.signature': 'التوقيع',

  'set.title': 'الإعدادات', 'set.pharmacy': 'بيانات الصيدلية', 'set.pharmacyName': 'اسم الصيدلية (عربي)', 'set.pharmacyNameFr': 'اسم الصيدلية (فرنسي)',
  'set.phone': 'الهاتف', 'set.address': 'العنوان', 'set.currency': 'العملة', 'set.logo': 'الشعار', 'set.logoChange': 'تغيير الشعار', 'set.logoRemove': 'إزالة',
  'set.appearance': 'المظهر واللغة', 'set.lang': 'اللغة', 'set.theme': 'الوضع', 'set.theme.auto': 'تلقائي', 'set.theme.light': 'نهاري', 'set.theme.dark': 'ليلي',
  'set.data': 'البيانات والنسخ الاحتياطي', 'set.export': 'تصدير نسخة احتياطية', 'set.import': 'استيراد نسخة احتياطية', 'set.exported': 'تم تصدير النسخة الاحتياطية',
  'set.lastBackup': 'آخر نسخة: {date}', 'set.neverBackup': 'لم تُصدَّر أي نسخة بعد', 'set.snapshots': 'لقطات الأمان التلقائية', 'set.restore': 'استعادة',
  'set.noSnapshots': 'تُنشأ لقطة تلقائيًا قبل كل استيراد', 'set.wipe': 'مسح كل البيانات', 'set.wipeTitle': 'مسح كل البيانات؟',
  'set.wipeBody': 'ستُحذف كل العمليات والحسابات من هذا الجهاز. تُحفظ لقطة أمان قبل المسح.', 'set.wipeConfirm': 'اكتب «مسح» للتأكيد', 'set.wipeWord': 'مسح',
  'set.saved': 'تم الحفظ', 'set.storage': 'التخزين', 'set.persisted': 'التخزين دائم على هذا الجهاز', 'set.notPersisted': 'قد يمسح المتصفح البيانات عند امتلاء الذاكرة — صدّر نسخًا احتياطية بانتظام',
  'set.memoryOnly': 'التخزين غير متاح: البيانات مؤقتة ولن تُحفظ!', 'set.integrity': 'سلامة البيانات', 'set.integrityOk': 'كل السجلات متسقة ({n#day})',
  'set.integrityIssues': 'ملاحظات على تسلسل الأيام: {n}', 'set.about': 'حول التطبيق', 'set.install': 'تثبيت التطبيق', 'set.installed': 'يعمل دون إنترنت',
  'set.snapshot.before-replace': 'قبل استبدال البيانات', 'set.snapshot.before-merge': 'قبل الدمج', 'set.snapshot.before-wipe': 'قبل المسح',
  'set.restoreTitle': 'استعادة اللقطة؟', 'set.restoreBody': 'ستحل بيانات اللقطة محل البيانات الحالية (تُحفظ لقطة للحالية أولًا).',

  'imp.title': 'استيراد نسخة احتياطية', 'imp.choose': 'اختيار ملف JSON', 'imp.checking': 'جارٍ التحقق من الملف…', 'imp.valid': 'الملف سليم',
  'imp.invalid': 'لا يمكن استيراد هذا الملف', 'imp.version': 'إصدار البنية: {v}', 'imp.migrated': 'سيُرحَّل تلقائيًا من الإصدار {v}',
  'imp.checksum.valid': 'البصمة الرقمية مطابقة', 'imp.checksum.invalid': 'البصمة لا تطابق: ربما عُدّل الملف يدويًا', 'imp.checksum.absent': 'لا توجد بصمة رقمية',
  'imp.replace': 'استبدال البيانات الحالية', 'imp.merge': 'دمج مع البيانات الحالية', 'imp.mergeHint': 'الأيام المتطابقة تُستبدل بما في الملف', 'imp.done': 'تم الاستيراد بنجاح',
  'imp.counts': 'المحتوى', 'imp.records': 'أيام', 'imp.bankEntries': 'حركات بنكية', 'imp.employees': 'عمال', 'imp.staffTx': 'عمليات عمال', 'imp.partners': 'شركاء', 'imp.partnerTx': 'عمليات شركاء', 'imp.apps': 'تطبيقات',
  'imp.replaceWarn': 'ستُستبدل البيانات الحالية ({n#day}). تُحفظ لقطة أمان تلقائيًا.',

  'backup.notJson': 'الملف ليس JSON صالحًا', 'backup.notObject': 'بنية الملف غير معروفة', 'backup.noData': 'لا يحتوي الملف على بيانات المحاسب',
  'backup.newer': 'الملف من إصدار أحدث من هذا التطبيق', 'backup.badRecord': 'سجل يومي رقم {index} بلا تاريخ صالح', 'backup.badRecordAmounts': 'مبالغ غير صالحة في يوم {date}',
  'backup.badExpense': 'مصروف غير صالح في يوم {date}', 'backup.duplicateDate': 'اليوم {date} مكرر في الملف', 'backup.badBankEntry': 'حركة بنكية رقم {index} غير صالحة',
  'backup.badStaffTx': 'عملية عامل رقم {index} غير صالحة', 'backup.badPartnerTx': 'عملية شريك رقم {index} غير صالحة', 'backup.checksumInvalid': 'البصمة الرقمية لا تطابق المحتوى',
  'backup.otherApp': 'الملف من تطبيق آخر ({app})', 'backup.recomputed': 'أعيد حساب نتيجة يوم {date} وفق المعادلة', 'backup.orphanBank': '{count} حركة بنكية لتطبيق غير موجود',
  'backup.orphanStaff': '{count} عملية لعامل غير موجود', 'backup.orphanPartner': 'عمليات لشريك غير موجود',

  'c.save': 'حفظ', 'c.cancel': 'إلغاء', 'c.delete': 'حذف', 'c.deleteQ': 'حذف هذه الحركة؟', 'c.edit': 'تعديل', 'c.close': 'إغلاق', 'c.add': 'إضافة', 'c.confirm': 'تأكيد', 'c.back': 'رجوع',
  'c.search': 'بحث', 'c.all': 'الكل', 'c.today': 'اليوم', 'c.yesterday': 'أمس', 'c.more': 'المزيد', 'c.less': 'أقل', 'c.optional': 'اختياري', 'c.loading': 'جارٍ التحميل…',
  'c.undo': 'تراجع', 'c.none': 'لا شيء', 'c.total': 'المجموع', 'c.count': 'العدد', 'c.days': 'أيام', 'c.vs': 'مقابل', 'c.retry': 'إعادة المحاولة', 'c.details': 'التفاصيل',
  'c.offline': 'أنت دون اتصال — كل شيء يعمل ويُحفظ محليًا', 'c.updateReady': 'يتوفر إصدار جديد', 'c.reload': 'تحديث', 'c.errorTitle': 'حدث خطأ', 'c.notFound': 'الصفحة غير موجودة',
  'c.goHome': 'العودة للرئيسية', 'c.skip': 'تخطي إلى المحتوى', 'c.menu': 'القائمة', 'c.of': 'من', 'c.noResults': 'لا نتائج', 'c.statement': 'كشف',
};

const fr = {
  'app.name': 'Comptable de Pharmacie',
  'app.short': 'Comptable',
  'nav.home': 'Accueil', 'nav.ledger': 'Journal', 'nav.entry': 'Saisir', 'nav.banks': 'Banques', 'nav.more': 'Plus',
  'nav.analytics': 'Analyses', 'nav.reports': 'Rapports', 'nav.staff': 'Employés', 'nav.partners': 'Associés', 'nav.settings': 'Réglages',
  'nav.daily': 'Quotidien', 'nav.accounts': 'Comptes', 'nav.insight': 'Analyse',

  'f.current': 'Caisse actuelle', 'f.previous': 'Caisse de la veille', 'f.previousShort': 'Caisse précédente', 'f.expenses': 'Dépenses', 'f.result': 'Résultat des ventes',
  'f.resultToday': 'Ventes du jour', 'f.equation': 'Caisse actuelle + Dépenses − Caisse de la veille',
  'f.notes': 'Notes', 'f.date': 'Date', 'f.amount': 'Montant', 'f.title': 'Libellé', 'f.note': 'Note', 'f.name': 'Nom', 'f.role': 'Poste',
  'f.salary': 'Salaire mensuel', 'f.phone': 'Téléphone', 'f.type': 'Type', 'f.month': 'Mois', 'f.share': 'Part (%)', 'f.color': 'Couleur',
  'f.nameAr': 'Nom en arabe', 'f.nameFr': 'Nom en français', 'f.opening': 'Solde d’ouverture (facultatif)', 'f.startMonth': 'Début du contrat',

  'home.status.done': 'Journée enregistrée', 'home.status.pending': 'Journée non enregistrée', 'home.status.lastWas': 'Dernière saisie : {date}',
  'home.record': 'Saisir la journée', 'home.edit': 'Modifier la journée', 'home.cashbox': 'Caisse',
  'home.vsPrev': 'par rapport au {date}', 'home.vsAvg': 'Moyenne 30 jours', 'home.trend': 'Évolution des ventes', 'home.days14': '14 dernières saisies',
  'home.banks': 'Applications bancaires', 'home.banksNote': 'Hors caisse · non incluses dans le résultat du jour', 'home.thisMonth': 'Ce mois',
  'home.recent': 'Dernières opérations', 'home.seeAll': 'Tout voir', 'home.empty.title': 'Commencez votre première journée',
  'home.empty.body': 'Saisissez la caisse et les dépenses : le résultat des ventes est calculé instantanément. Ou importez la sauvegarde de la version précédente.',
  'home.empty.import': 'Importer une sauvegarde', 'home.lastResult': 'Dernier résultat enregistré', 'home.todayResult': 'Résultat du jour',
  'home.bankToday': 'Aujourd’hui', 'home.addBank': 'Saisir des mouvements', 'home.noBank': 'Aucun mouvement ce mois',

  'entry.new': 'Nouvelle journée', 'entry.edit': 'Modifier la journée', 'entry.fromRecord': 'Repris du {date}', 'entry.prevDiffers': 'Caisse enregistrée le {date} : {amount}', 'entry.usePrev': 'Utiliser', 'entry.noPrev': 'Aucune journée précédente : saisissez le montant',
  'entry.addExpense': 'Ajouter une dépense', 'entry.expenseTitle': 'Libellé de la dépense', 'entry.quick': 'Raccourcis', 'entry.review': 'Vérifier',
  'entry.confirm': 'Valider et enregistrer', 'entry.back': 'Revenir', 'entry.saved': 'Journée du {date} enregistrée', 'entry.updated': 'Journée du {date} mise à jour',
  'entry.existsTitle': 'Cette journée existe déjà', 'entry.existsBody': 'La journée du {date} a un résultat de {amount}. La modifier plutôt que créer un doublon ?',
  'entry.openExisting': 'Ouvrir pour modifier', 'entry.exprHint': 'Vous pouvez écrire 2700+700', 'entry.unlock': 'Modifier', 'entry.reviewTitle': 'Vérifiez avant de valider',
  'entry.propagate': 'Mettre à jour la caisse de la veille du jour suivant ({date}) pour garder la continuité', 'entry.history': 'Historique des modifications',
  'entry.noExpenses': 'Aucune dépense', 'entry.discardTitle': 'Abandonner les modifications ?', 'entry.discardBody': 'La journée n’est pas encore enregistrée.', 'entry.discard': 'Abandonner',
  'entry.fixErrors': 'Corrigez d’abord les champs signalés',

  'warn.negativeResult': 'Résultat négatif. Vérifiez la caisse actuelle et les dépenses.',
  'warn.zeroResult': 'Le résultat est nul.',
  'warn.chainMismatch': 'La caisse de la veille ne correspond pas à celle du {date} ({amount}).',
  'warn.gap': '{days} jour(s) non saisi(s) après le {date}.',
  'warn.unusual': 'Résultat très éloigné de la moyenne ({avg}).',

  'err.required': 'Champ obligatoire', 'err.number': 'Saisissez un nombre valide', 'err.comma': 'La virgule (,) sépare les milliers. Pour les décimales, utilisez le point (.)', 'err.negative': 'Le montant ne peut pas être négatif',
  'err.tooLarge': 'Montant trop élevé', 'err.decimals': 'Deux décimales au maximum', 'err.date': 'Date invalide',
  'err.futureDate': 'Impossible de saisir une date future', 'err.duplicateDay': 'Cette journée existe déjà', 'err.zeroExpense': 'Une dépense ne peut pas être nulle',
  'err.tooLong': 'Texte trop long', 'err.generic': 'Une erreur inattendue est survenue', 'err.storage': 'Échec de l’enregistrement local',

  'ledger.title': 'Journal comptable', 'ledger.search': 'Aller à une date', 'ledger.days': '{n} j', 'ledger.avg': 'Moyenne',
  'ledger.empty': 'Aucune opération sur cette période', 'ledger.export': 'Exporter', 'ledger.notFound': 'Aucune opération le {date}',
  'ledger.delete': 'Supprimer', 'ledger.deleteTitle': 'Supprimer la journée du {date} ?', 'ledger.deleteBody': 'Cette journée sera définitivement supprimée. Exportez une sauvegarde au préalable.',
  'ledger.deleted': 'Journée supprimée', 'ledger.compare': 'Comparaisons', 'ledger.vsPrevDay': 'Journée précédente', 'ledger.vsMonthAvg': 'Moyenne du mois',
  'ledger.vsLastWeek': 'Même jour la semaine passée', 'ledger.issues': 'Alertes de continuité', 'ledger.chainIssue': 'Ne correspond pas au {date}',
  'ledger.exportCsv': 'Tableau CSV', 'ledger.exportPdf': 'Rapport PDF', 'ledger.exportJson': 'Sauvegarde JSON',

  'period.today': 'Aujourd’hui', 'period.week': 'Cette semaine', 'period.month': 'Ce mois', 'period.lastMonth': 'Mois dernier', 'period.3m': '3 mois',
  'period.year': 'Cette année', 'period.all': 'Tout', 'period.custom': 'Personnalisé', 'period.from': 'Du', 'period.to': 'Au',
  'g.day': 'Jour', 'g.week': 'Semaine', 'g.month': 'Mois', 'g.year': 'Année',

  'banks.title': 'Applications bancaires', 'banks.subtitle': 'Les encaissements des applications sont séparés de la caisse et n’entrent pas dans le résultat du jour.',
  'banks.record': 'Saisir les mouvements', 'banks.manage': 'Gérer les applications', 'banks.add': 'Ajouter une application', 'banks.editApp': 'Modifier l’application',
  'banks.in': 'Entrées', 'banks.out': 'Sorties', 'banks.net': 'Net', 'banks.total': 'Total', 'banks.balance': 'Solde', 'banks.share': 'Part',
  'banks.entries': 'Opérations', 'banks.lastEntry': 'Dernier mouvement', 'banks.none': 'Aucun mouvement', 'banks.hidden': 'Masquée', 'banks.hide': 'Masquer', 'banks.show': 'Afficher',
  'banks.deleteTitle': 'Supprimer {name} ?', 'banks.deleteBody': 'L’application et ses {n} mouvements seront supprimés. Action irréversible.', 'banks.saved': 'Mouvements enregistrés',
  'banks.dayEntry': 'Mouvements du', 'banks.existing': 'Déjà saisi : {amount}', 'banks.entryEdit': 'Modifier le mouvement', 'banks.moveUp': 'Monter',
  'banks.allApps': 'Toutes', 'banks.noApps': 'Aucune application. Ajoutez-en une pour commencer.', 'banks.balanceHint': 'Le solde apparaît si un solde d’ouverture est défini',

  'staff.title': 'Comptes des employés', 'staff.add': 'Ajouter un employé', 'staff.edit': 'Modifier l’employé', 'staff.addTx': 'Nouvelle opération', 'staff.statement': 'Relevé de compte',
  'staff.due': 'Dû', 'staff.paid': 'Payé', 'staff.remaining': 'Reste', 'staff.balance': 'Solde cumulé', 'staff.owes': 'Dû à l’employé', 'staff.overpaid': 'Trop-perçu',
  'staff.type.payment': 'Paiement de salaire', 'staff.type.advance': 'Avance', 'staff.type.bonus': 'Prime / dû', 'staff.type.deduction': 'Retenue', 'staff.type.settlement': 'Règlement',
  'staff.empty': 'Aucun employé pour l’instant', 'staff.deleteTitle': 'Supprimer {name} ?', 'staff.deleteBody': 'L’employé et ses {n} opérations seront supprimés. Action irréversible.',
  'staff.thisMonth': 'Mois en cours', 'staff.inactive': 'Inactif', 'staff.active': 'Actif', 'staff.search': 'Rechercher un nom', 'staff.totalPayroll': 'Masse salariale mensuelle',
  'staff.allTypes': 'Tous les types', 'staff.settleHint': 'Le règlement est compté comme payé et solde le reste', 'staff.settleFill': 'Utiliser le reste',

  'partners.title': 'Registre des associés', 'partners.add': 'Ajouter un associé', 'partners.edit': 'Modifier l’associé', 'partners.addTx': 'Nouvelle opération',
  'partners.type.contribution': 'Apport', 'partners.type.profit': 'Part des bénéfices', 'partners.type.withdrawal': 'Retrait', 'partners.type.adjust': 'Ajustement (±)',
  'partners.balance': 'Solde', 'partners.credit': 'Crédit', 'partners.debit': 'Débit', 'partners.opening': 'Solde d’ouverture', 'partners.closing': 'Solde de clôture',
  'partners.empty': 'Aucun associé pour l’instant', 'partners.noTx': 'Aucune opération sur cette période', 'partners.deleteTitle': 'Supprimer {name} ?',
  'partners.deleteBody': 'L’associé et ses {n} opérations seront supprimés. Action irréversible.', 'partners.adjustHint': 'Saisissez un montant négatif pour déduire, ex. -5000', 'partners.total': 'Total des soldes associés',

  'an.title': 'Analyses financières', 'an.sales': 'Ventes', 'an.expenses': 'Dépenses', 'an.avg': 'Moyenne quotidienne', 'an.best': 'Meilleur résultat', 'an.worst': 'Plus faible résultat',
  'an.vsPrev': 'Par rapport à la période précédente', 'an.prevPeriod': 'Période précédente', 'an.trend': 'Tendance', 'an.trendUp': 'Tendance haussière d’environ {v} par jour', 'an.trendDown': 'Tendance baissière d’environ {v} par jour',
  'an.trendFlat': 'Tendance stable', 'an.ma': 'Moyenne mobile 7 jours', 'an.weekday': 'Résultat moyen par jour de la semaine', 'an.topExpenses': 'Principaux postes de dépenses',
  'an.banks': 'Analyse des applications bancaires', 'an.banksNote': 'Indépendante du résultat de caisse', 'an.empty': 'Pas assez de données sur cette période', 'an.days': 'Jours saisis',
  'an.median': 'Médiane', 'an.table': 'Voir en tableau', 'an.chart': 'Voir en graphique', 'an.noPrev': 'Pas de données pour la période précédente',

  'rep.title': 'Rapports', 'rep.daily': 'Rapport journalier', 'rep.weekly': 'Rapport hebdomadaire', 'rep.monthly': 'Rapport mensuel', 'rep.annual': 'Rapport annuel', 'rep.custom': 'Période personnalisée', 'rep.s.daily': 'Jour', 'rep.s.weekly': 'Semaine', 'rep.s.monthly': 'Mois', 'rep.s.annual': 'Année', 'rep.s.custom': 'Période',
  'rep.lang': 'Langue du rapport', 'rep.generate': 'Aperçu du rapport', 'rep.print': 'Enregistrer en PDF / Imprimer', 'rep.close': 'Fermer l’aperçu', 'rep.sections': 'Contenu',
  'rep.includeBanks': 'Applications bancaires', 'rep.includeExpenses': 'Détail des dépenses', 'rep.generated': 'Généré le {date}', 'rep.period': 'Période',
  'rep.summary': 'Synthèse', 'rep.details': 'Détail journalier', 'rep.total': 'Total', 'rep.page': 'Page', 'rep.hint': 'Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.',
  'rep.dayOf': 'Journée du', 'rep.weekOf': 'Semaine du', 'rep.monthOf': 'Mois', 'rep.yearOf': 'Année', 'rep.signature': 'Signature',

  'set.title': 'Réglages', 'set.pharmacy': 'La pharmacie', 'set.pharmacyName': 'Nom (arabe)', 'set.pharmacyNameFr': 'Nom (français)',
  'set.phone': 'Téléphone', 'set.address': 'Adresse', 'set.currency': 'Devise', 'set.logo': 'Logo', 'set.logoChange': 'Changer le logo', 'set.logoRemove': 'Retirer',
  'set.appearance': 'Apparence et langue', 'set.lang': 'Langue', 'set.theme': 'Thème', 'set.theme.auto': 'Auto', 'set.theme.light': 'Clair', 'set.theme.dark': 'Sombre',
  'set.data': 'Données et sauvegardes', 'set.export': 'Exporter une sauvegarde', 'set.import': 'Importer une sauvegarde', 'set.exported': 'Sauvegarde exportée',
  'set.lastBackup': 'Dernière sauvegarde : {date}', 'set.neverBackup': 'Aucune sauvegarde exportée', 'set.snapshots': 'Instantanés de sécurité', 'set.restore': 'Restaurer',
  'set.noSnapshots': 'Un instantané est créé avant chaque import', 'set.wipe': 'Effacer toutes les données', 'set.wipeTitle': 'Effacer toutes les données ?',
  'set.wipeBody': 'Toutes les opérations et comptes de cet appareil seront supprimés. Un instantané est conservé.', 'set.wipeConfirm': 'Tapez « EFFACER » pour confirmer', 'set.wipeWord': 'EFFACER',
  'set.saved': 'Enregistré', 'set.storage': 'Stockage', 'set.persisted': 'Stockage persistant sur cet appareil', 'set.notPersisted': 'Le navigateur peut effacer les données en cas de manque d’espace — exportez régulièrement',
  'set.memoryOnly': 'Stockage indisponible : les données ne seront pas conservées !', 'set.integrity': 'Intégrité des données', 'set.integrityOk': 'Toutes les journées sont cohérentes ({n} j)',
  'set.integrityIssues': '{n} alerte(s) de continuité', 'set.about': 'À propos', 'set.install': 'Installer l’application', 'set.installed': 'Fonctionne hors ligne',
  'set.snapshot.before-replace': 'Avant remplacement', 'set.snapshot.before-merge': 'Avant fusion', 'set.snapshot.before-wipe': 'Avant effacement',
  'set.restoreTitle': 'Restaurer l’instantané ?', 'set.restoreBody': 'Les données de l’instantané remplaceront les données actuelles (un instantané de l’état actuel est créé).',

  'imp.title': 'Importer une sauvegarde', 'imp.choose': 'Choisir un fichier JSON', 'imp.checking': 'Vérification du fichier…', 'imp.valid': 'Fichier valide',
  'imp.invalid': 'Ce fichier ne peut pas être importé', 'imp.version': 'Version du schéma : {v}', 'imp.migrated': 'Migration automatique depuis la version {v}',
  'imp.checksum.valid': 'Empreinte numérique conforme', 'imp.checksum.invalid': 'Empreinte non conforme : fichier modifié manuellement ?', 'imp.checksum.absent': 'Aucune empreinte numérique',
  'imp.replace': 'Remplacer les données actuelles', 'imp.merge': 'Fusionner avec les données', 'imp.mergeHint': 'Les journées identiques sont remplacées par celles du fichier', 'imp.done': 'Import réussi',
  'imp.counts': 'Contenu', 'imp.records': 'journées', 'imp.bankEntries': 'mouvements bancaires', 'imp.employees': 'employés', 'imp.staffTx': 'opérations employés', 'imp.partners': 'associés', 'imp.partnerTx': 'opérations associés', 'imp.apps': 'applications',
  'imp.replaceWarn': 'Les données actuelles ({n} journées) seront remplacées. Un instantané est créé automatiquement.',

  'backup.notJson': 'Ce fichier n’est pas un JSON valide', 'backup.notObject': 'Structure de fichier inconnue', 'backup.noData': 'Le fichier ne contient pas de données du Comptable',
  'backup.newer': 'Fichier issu d’une version plus récente', 'backup.badRecord': 'Journée n°{index} sans date valide', 'backup.badRecordAmounts': 'Montants invalides le {date}',
  'backup.badExpense': 'Dépense invalide le {date}', 'backup.duplicateDate': 'La journée {date} est en double', 'backup.badBankEntry': 'Mouvement bancaire n°{index} invalide',
  'backup.badStaffTx': 'Opération employé n°{index} invalide', 'backup.badPartnerTx': 'Opération associé n°{index} invalide', 'backup.checksumInvalid': 'L’empreinte ne correspond pas au contenu',
  'backup.otherApp': 'Fichier d’une autre application ({app})', 'backup.recomputed': 'Résultat du {date} recalculé selon la formule', 'backup.orphanBank': '{count} mouvement(s) pour une application inconnue',
  'backup.orphanStaff': '{count} opération(s) pour un employé inconnu', 'backup.orphanPartner': 'Opérations pour un associé inconnu',

  'c.save': 'Enregistrer', 'c.cancel': 'Annuler', 'c.delete': 'Supprimer', 'c.deleteQ': 'Supprimer ce mouvement ?', 'c.edit': 'Modifier', 'c.close': 'Fermer', 'c.add': 'Ajouter', 'c.confirm': 'Confirmer', 'c.back': 'Retour',
  'c.search': 'Rechercher', 'c.all': 'Tout', 'c.today': 'Aujourd’hui', 'c.yesterday': 'Hier', 'c.more': 'Plus', 'c.less': 'Moins', 'c.optional': 'facultatif', 'c.loading': 'Chargement…',
  'c.undo': 'Annuler', 'c.none': 'Aucun', 'c.total': 'Total', 'c.count': 'Nombre', 'c.days': 'jours', 'c.vs': 'vs', 'c.retry': 'Réessayer', 'c.details': 'Détails',
  'c.offline': 'Hors ligne — tout fonctionne et reste enregistré localement', 'c.updateReady': 'Une nouvelle version est disponible', 'c.reload': 'Mettre à jour', 'c.errorTitle': 'Une erreur est survenue', 'c.notFound': 'Page introuvable',
  'c.goHome': 'Retour à l’accueil', 'c.skip': 'Aller au contenu', 'c.menu': 'Menu', 'c.of': 'sur', 'c.noResults': 'Aucun résultat', 'c.statement': 'Relevé',
};

// ---------------- v3.1 additions ----------------
Object.assign(ar, {
  'gt.title': 'الحصيلة الإجمالية', 'gt.cash': 'المبيعات النقدية', 'gt.bank': 'المبيعات البنكية المؤهلة', 'gt.bankShort': 'البنكية المؤهلة',
  'gt.note': 'النقدية + صافي البنكية المؤهلة · ليست ربحًا صافيًا', 'gt.dist': 'توزيع الحصيلة: نقدي / بنكي',
  'gt.formula': 'الحصيلة الإجمالية = المبيعات النقدية + صافي المبيعات البنكية المؤهلة',
  'gt.notProfit': 'الحصيلة الإجمالية ليست ربحًا صافيًا: المصاريف مخصومة أصلًا داخل معادلة المبيعات النقدية ولا تُخصم مرة ثانية.',
  'gt.excluded': 'مستبعد من الحصيلة', 'gt.excludedHint': 'تحويلات داخلية، إيداعات نقدية محسوبة في الصندوق، سحوبات، ومبالغ مكررة محتملة',
  'gt.dupWarn': 'حركات مكررة محتملة مستبعدة: {n}', 'gt.refunds': 'استرجاعات للزبائن', 'gt.today': 'حصيلة اليوم', 'gt.month': 'حصيلة الشهر',
  'gt.daily': 'الحصيلة اليومية', 'gt.share': 'الحصة', 'gt.withBank': 'مع البنكية',
  'bk.kind': 'نوع الحركة', 'bk.sale': 'مبيعات', 'bk.transfer': 'تحويل داخلي', 'bk.cashDeposit': 'إيداع نقدي محسوب في الصندوق',
  'bk.withdrawal': 'سحب', 'bk.refund': 'استرجاع لزبون', 'bk.dup': 'مكررة محتملة', 'bk.notDup': 'هذه حركة حقيقية وليست مكررة',
  'bk.kindHint': 'المبيعات وحدها تدخل في الحصيلة الإجمالية؛ الاسترجاع يُطرح منها، والباقي يُستبعد.',
  'bk.dupHint': 'توجد حركة مطابقة (نفس التطبيق والتاريخ والمبلغ). لن تُحتسب مرتين إلا إذا أكدت أنها حقيقية.',
  'rep.pageOf': 'صفحة {n} من {total}', 'rep.cont': '(تابع)', 'rep.pdf': 'تنزيل PDF', 'rep.share': 'مشاركة', 'rep.printOnly': 'طباعة',
  'rep.building': 'جارٍ إنشاء PDF… {n}/{total}', 'rep.pdfDone': 'تم إنشاء ملف PDF', 'rep.pdfFail': 'تعذّر إنشاء PDF، استخدم زر الطباعة',
  'rep.shared': 'تمت المشاركة', 'rep.stamp': 'الختم', 'rep.signResp': 'توقيع المسؤول', 'rep.chartDaily': 'الحصيلة اليومية: نقدي وبنكي',
  'rep.chartMonthly': 'الحصيلة الشهرية: نقدي وبنكي', 'rep.equation': 'معادلة الصندوق', 'rep.bankDetail': 'التطبيقات البنكية',
  'rep.excludedLine': 'مستبعد: تحويلات {a} · إيداعات نقدية {b} · سحوبات {c} · مكررات {d}', 'rep.days': 'أيام مسجلة',
  'rep.statement': 'كشف حساب', 'rep.empStatement': 'كشف حساب عامل', 'rep.partnerStatement': 'كشف حساب شريك',
  'rep.hint2': 'التقرير مقسّم إلى صفحات A4 جاهزة. «تنزيل PDF» يحفظ ملفًا مباشرة، و«طباعة» تفتح نافذة الطباعة.',
  'rep.vsPrev': 'مقارنة بالفترة السابقة', 'rep.preview': 'معاينة', 'rep.lowData': 'لا يُعرض الرسم لعدم كفاية البيانات',
  'st.btn': 'كشف الحساب', 'st.period': 'فترة الكشف', 'st.thisMonth': 'هذا الشهر', 'st.lastMonth': 'الشهر الماضي', 'st.thisYear': 'هذه السنة',
  'st.all': 'كل الفترات', 'st.custom': 'فترة مخصصة', 'st.opening': 'الرصيد الافتتاحي', 'st.closing': 'الرصيد الختامي',
  'st.desc': 'البيان', 'st.plus': 'له (+)', 'st.minus': 'عليه (−)', 'st.running': 'الرصيد', 'st.salaryOf': 'راتب {m}',
  'st.dues': 'المستحقات', 'st.received': 'المقبوض', 'st.payments': 'دفعات الراتب', 'st.advances': 'السلف', 'st.settlements': 'التسويات النقدية',
  'st.deductions': 'الخصومات', 'st.bonuses': 'الإضافات', 'st.remaining': 'المتبقي', 'st.months': 'أشهر محسوبة',
  'st.empFor': 'لصالح العامل: مبلغ مستحق له على الصيدلية', 'st.empAgainst': 'على العامل: قبض أكثر من مستحقه', 'st.empZero': 'الحساب مسدَّد بالكامل',
  'st.pFor': 'لصالح الشريك: له هذا المبلغ على الصيدلية', 'st.pAgainst': 'على الشريك: سحب أكثر مما له', 'st.pZero': 'الحساب متوازن',
  'st.advanceNote': 'السلفة مبلغ مدفوع مسبقًا من الراتب وتُحتسب مرة واحدة؛ لا تُسجَّل معها خصمًا عند التسوية.',
  'st.search': 'بحث في البيان والملاحظات والمبالغ', 'st.tx': 'سجل العمليات', 'st.noTx': 'لا توجد عمليات في هذه الفترة',
  'st.deposits': 'الإيداعات (المساهمات)', 'st.profits': 'حصص الأرباح', 'st.withdrawals': 'السحوبات', 'st.adjustments': 'التسويات (±)',
  'st.current': 'الرصيد الحالي', 'st.openingField': 'الرصيد الافتتاحي', 'st.openingHint': 'الرصيد قبل أول عملية مسجلة: موجب لصالح الشريك، سالب عليه',
  'st.edit': 'تعديل', 'st.preview': 'معاينة الكشف', 'st.accountOf': 'حساب {name}', 'st.balanceFor': 'لصالح', 'st.balanceAgainst': 'على',
  'st.settleCash': 'تسوية نقدية', 'st.settleHint2': 'التسوية مبلغ نقدي يغلق المتبقي. السلفة تُحتسب مرة واحدة ولا تُسجَّل معها خصمًا.',
  'an.trendNA': 'بيانات غير كافية لتحديد الاتجاه',
  'logo.title': 'الشعار', 'logo.add': 'إضافة شعار من الصور', 'logo.change': 'تغيير الشعار', 'logo.remove': 'إزالة الشعار',
  'logo.hint': 'PNG أو JPG أو WebP · تُضغط الصورة على جهازك دون تشويه. يُطبَّق بعد الحفظ.',
  'logo.working': 'جارٍ تجهيز الصورة…', 'logo.ready': 'معاينة: {w}×{h} بكسل · {kb} ك.ب — احفظ لتطبيق الشعار',
  'logo.removed': 'ستعود الأيقونة الافتراضية بعد الحفظ', 'logo.err.type': 'صيغة غير مدعومة. اختر صورة PNG أو JPG أو WebP',
  'logo.err.decode': 'تعذّرت قراءة الصورة. جرّب صورة أخرى', 'logo.err.size': 'الصورة كبيرة جدًا حتى بعد الضغط. جرّب صورة أبسط', 'logo.err.none': 'لم تُختر صورة',
});
Object.assign(fr, {
  'gt.title': 'Recette globale', 'gt.cash': 'Ventes en espèces', 'gt.bank': 'Ventes bancaires retenues', 'gt.bankShort': 'Bancaires retenues',
  'gt.note': 'Espèces + bancaires nettes retenues · pas un bénéfice net', 'gt.dist': 'Répartition : espèces / banque',
  'gt.formula': 'Recette globale = ventes en espèces + ventes bancaires nettes retenues',
  'gt.notProfit': 'La recette globale n’est pas un bénéfice net : les dépenses sont déjà déduites dans l’équation des ventes en espèces et ne sont pas déduites une seconde fois.',
  'gt.excluded': 'Exclu de la recette', 'gt.excludedHint': 'Virements internes, dépôts d’espèces déjà comptés, retraits et doublons probables',
  'gt.dupWarn': 'Doublons probables exclus : {n}', 'gt.refunds': 'Remboursements clients', 'gt.today': 'Recette du jour', 'gt.month': 'Recette du mois',
  'gt.daily': 'Recette quotidienne', 'gt.share': 'Part', 'gt.withBank': 'avec la banque',
  'bk.kind': 'Nature', 'bk.sale': 'Ventes', 'bk.transfer': 'Virement interne', 'bk.cashDeposit': 'Dépôt d’espèces déjà compté',
  'bk.withdrawal': 'Retrait', 'bk.refund': 'Remboursement client', 'bk.dup': 'Doublon probable', 'bk.notDup': 'Opération réelle, pas un doublon',
  'bk.kindHint': 'Seules les ventes entrent dans la recette globale ; un remboursement s’en déduit, le reste est exclu.',
  'bk.dupHint': 'Une opération identique existe (même application, date et montant). Elle ne sera pas comptée deux fois sauf confirmation.',
  'rep.pageOf': 'Page {n} sur {total}', 'rep.cont': '(suite)', 'rep.pdf': 'Télécharger le PDF', 'rep.share': 'Partager', 'rep.printOnly': 'Imprimer',
  'rep.building': 'Création du PDF… {n}/{total}', 'rep.pdfDone': 'PDF créé', 'rep.pdfFail': 'Impossible de créer le PDF, utilisez Imprimer',
  'rep.shared': 'Partagé', 'rep.stamp': 'Cachet', 'rep.signResp': 'Signature du responsable', 'rep.chartDaily': 'Recette quotidienne : espèces et banque',
  'rep.chartMonthly': 'Recette mensuelle : espèces et banque', 'rep.equation': 'Équation de caisse', 'rep.bankDetail': 'Applications bancaires',
  'rep.excludedLine': 'Exclu : virements {a} · dépôts d’espèces {b} · retraits {c} · doublons {d}', 'rep.days': 'Jours saisis',
  'rep.statement': 'Relevé de compte', 'rep.empStatement': 'Relevé de compte employé', 'rep.partnerStatement': 'Relevé de compte associé',
  'rep.hint2': 'Le rapport est mis en pages A4. « Télécharger le PDF » enregistre un fichier, « Imprimer » ouvre la boîte d’impression.',
  'rep.vsPrev': 'Par rapport à la période précédente', 'rep.preview': 'Aperçu', 'rep.lowData': 'Graphique masqué : données insuffisantes',
  'st.btn': 'Relevé de compte', 'st.period': 'Période du relevé', 'st.thisMonth': 'Ce mois', 'st.lastMonth': 'Mois dernier', 'st.thisYear': 'Cette année',
  'st.all': 'Toutes les périodes', 'st.custom': 'Personnalisée', 'st.opening': 'Solde d’ouverture', 'st.closing': 'Solde de clôture',
  'st.desc': 'Libellé', 'st.plus': 'Crédit (+)', 'st.minus': 'Débit (−)', 'st.running': 'Solde', 'st.salaryOf': 'Salaire {m}',
  'st.dues': 'Dus', 'st.received': 'Perçu', 'st.payments': 'Paiements de salaire', 'st.advances': 'Avances', 'st.settlements': 'Règlements en espèces',
  'st.deductions': 'Retenues', 'st.bonuses': 'Compléments', 'st.remaining': 'Reste', 'st.months': 'Mois comptés',
  'st.empFor': 'En faveur de l’employé : somme due par la pharmacie', 'st.empAgainst': 'À la charge de l’employé : trop-perçu', 'st.empZero': 'Compte soldé',
  'st.pFor': 'En faveur de l’associé : la pharmacie lui doit ce montant', 'st.pAgainst': 'À la charge de l’associé : retraits supérieurs à ses droits', 'st.pZero': 'Compte équilibré',
  'st.advanceNote': 'Une avance est un paiement anticipé du salaire, comptée une seule fois ; ne pas saisir de retenue en plus lors du règlement.',
  'st.search': 'Rechercher libellé, note ou montant', 'st.tx': 'Historique', 'st.noTx': 'Aucune opération sur cette période',
  'st.deposits': 'Apports', 'st.profits': 'Parts de bénéfices', 'st.withdrawals': 'Retraits', 'st.adjustments': 'Ajustements (±)',
  'st.current': 'Solde actuel', 'st.openingField': 'Solde d’ouverture', 'st.openingHint': 'Solde avant la première opération : positif en faveur de l’associé, négatif à sa charge',
  'st.edit': 'Modifier', 'st.preview': 'Aperçu du relevé', 'st.accountOf': 'Compte de {name}', 'st.balanceFor': 'En faveur', 'st.balanceAgainst': 'À charge',
  'st.settleCash': 'Règlement en espèces', 'st.settleHint2': 'Le règlement est un versement qui solde le reste. Une avance compte une seule fois : pas de retenue en plus.',
  'an.trendNA': 'Données insuffisantes pour dégager une tendance',
  'logo.title': 'Logo', 'logo.add': 'Ajouter un logo depuis la galerie', 'logo.change': 'Changer le logo', 'logo.remove': 'Retirer le logo',
  'logo.hint': 'PNG, JPG ou WebP · l’image est compressée sur l’appareil, sans déformation. Appliqué à l’enregistrement.',
  'logo.working': 'Préparation de l’image…', 'logo.ready': 'Aperçu : {w}×{h} px · {kb} Ko — enregistrez pour appliquer',
  'logo.removed': 'L’icône par défaut reviendra à l’enregistrement', 'logo.err.type': 'Format non pris en charge. Choisissez une image PNG, JPG ou WebP',
  'logo.err.decode': 'Image illisible. Essayez une autre image', 'logo.err.size': 'Image trop lourde même après compression. Essayez une image plus simple', 'logo.err.none': 'Aucune image choisie',
});

// ---------------- v3.3: payment apps are collection methods; total collections is the main figure ----------------
Object.assign(ar, {
  'nav.banks': 'التطبيقات',
  'banks.title': 'التطبيقات البنكية', 'banks.subtitle': 'مستقلة عن الصندوق النقدي وتدخل في الحصيلة الإجمالية',
  'home.banks': 'التطبيقات البنكية', 'home.banksNote': 'مستقلة عن الصندوق النقدي وتدخل في الحصيلة الإجمالية',
  'an.banksNote': 'مستقلة عن الصندوق النقدي وتدخل في الحصيلة الإجمالية',
  'banks.record': 'تسجيل حصائل التطبيقات', 'home.addBank': 'تسجيل حصيلة تطبيق',
  'banks.lastEntry': 'آخر تسجيل', 'banks.none': 'لا توجد حصائل مسجلة', 'banks.total': 'إجمالي الحصيلة',
  'banks.saved': 'حُفظت الحصائل', 'banks.entryEdit': 'تعديل الحصيلة', 'banks.dayEntry': 'حصائل يوم', 'banks.entries': 'الحصائل',
  'banks.deleteBody': 'سيُحذف التطبيق وكل حصائله ({n#entry}). لا يمكن التراجع.',
  'banks.daysRec': 'أيام مسجلة: {n}', 'banks.daysRecS': 'أيام التسجيل', 'banks.avgDay': 'المتوسط اليومي',
  'banks.search': 'ابحث عن تطبيق', 'banks.sort': 'الترتيب', 'banks.sortAmount': 'الأعلى مبلغًا', 'banks.sortAmountAsc': 'الأقل مبلغًا',
  'banks.sortLast': 'آخر تسجيل', 'banks.sortName': 'الاسم', 'banks.sortNew': 'الأحدث أولًا', 'banks.sortOld': 'الأقدم أولًا',
  'banks.withData': 'المسجّلة فقط', 'banks.noMatch': 'لا توجد تطبيقات مطابقة', 'banks.history': 'سجل الحصائل',
  'an.banks': 'التطبيقات البنكية', 'c.deleteQ': 'حذف هذه الحصيلة؟',
  'gt.bank': 'المبيعات عبر التطبيقات', 'gt.bankS': 'التطبيقات', 'gt.bankShort': 'التطبيقات', 'gt.bankTotal': 'إجمالي التطبيقات البنكية',
  'gt.note': 'النقدية + التطبيقات البنكية · ليست ربحًا صافيًا', 'gt.dist': 'التوزيع: نقدي / تطبيقات',
  'gt.formula': 'الحصيلة الإجمالية = المبيعات النقدية + المبيعات عبر التطبيقات', 'gt.withBank': 'مع التطبيقات',
  'home.status.done': 'مسجّل اليوم', 'home.status.pending': 'لم يُسجَّل اليوم', 'home.lastTotal': 'آخر حصيلة مسجلة',
  'home.vsPrevShort': 'مقارنة بالسابق', 'home.nDays': '{n#day}', 'home.monthTotal': 'إجمالي الشهر', 'home.trend': 'تطور الحصيلة',
  'home.todayAppsOnly': 'حصائل تطبيقات اليوم مسجلة ({amount}) ولم تُسجَّل عملية الصندوق بعد.',
  'home.appsMonth': 'إجمالي {month}', 'home.noApps': 'لا توجد حصائل تطبيقات هذا الشهر',
  'col.app': 'التطبيق', 'col.amount': 'مبلغ الحصيلة', 'col.noneDay': 'لا توجد حصائل تطبيقات مسجلة لهذا اليوم',
  'col.notRecorded': 'غير مسجّلة', 'col.notRecordedS': 'لم تُسجَّل', 'col.editDay': 'تعديل حصائل اليوم',
  'col.missing': 'غير مسجلة لهذا اليوم: {list}', 'col.appsPending': 'التطبيقات لم تُسجَّل',
  'col.multi': 'أكثر من تسجيل لهذا اليوم (المجموع {amount}). عدّله من صفحة التطبيق.',
  'col.hint': 'اترك الحقل فارغًا إن لم تُسجَّل الحصيلة، واكتب 0 إن كانت صفرًا فعلًا.',
  'col.clearTitle': 'حذف الحصائل التي أفرغتها؟', 'col.clearBody': 'أفرغت: {list} ليوم {date}. ستُحذف هذه الحصائل.',
  'col.nothing': 'لا توجد تغييرات', 'col.dateTaken': 'هذا التطبيق مسجّل في هذا التاريخ ({amount}). عدّل ذلك التسجيل بدل إنشاء تكرار.',
  'rv.title': 'حركات تحتاج مراجعة', 'rv.title1': 'مراجعة حركة',
  'rv.body': 'حركات من نسخ سابقة (سحب، تحويل، استرجاع…) أو مكررة. لا تُحتسب في الحصيلة حتى تراجعها: اعتمدها كحصيلة أو احذفها.',
  'rv.badge': '{n} للمراجعة', 'rv.banner': 'توجد {n} حركة قديمة تحتاج مراجعة ولا تُحتسب في الحصيلة.', 'rv.open': 'مراجعة',
  'rv.dayNote': '{n} حركة لهذا اليوم تحتاج مراجعة ولم تُحتسب.', 'rv.accept': 'اعتماد كحصيلة',
  'rv.why.dup': 'مطابقة لتسجيل آخر (نفس التطبيق والتاريخ والمبلغ).', 'rv.why.old': 'نوعها في النسخ السابقة لا يدل بوضوح على مبيعات.',
  'rv.what': 'اعتمدها كحصيلة إن كانت مبيعات فعلية، أو احذفها.',
  'rv.dupConfirm': 'يوجد تسجيل آخر لهذا التطبيق في اليوم نفسه ({amount}) وسيُحتسب الاثنان معًا. هل أنت متأكد؟',
  'rv.reportNote': '{n} حركة قديمة أو مكررة بانتظار المراجعة لم تُحتسب في هذا التقرير.',
  'ledger.incomplete': '{n} يوم بتطبيقات دون عملية صندوق', 'ledger.avgTotal': 'متوسط الحصيلة',
  'ledger.deleteBody2': 'ستُحذف عملية الصندوق لهذا اليوم، وتبقى حصائل التطبيقات محفوظة. يُنصح بتصدير نسخة احتياطية أولًا.',
  'f.equation2': 'المبيعات النقدية = الموجود الآن + المصاريف − الموجود السابق',
  'rep.noCash': 'لا توجد عملية صندوق لهذا اليوم', 'rep.daysN': 'أيام مسجلة: {n}', 'rep.cashMove': 'تغير الصندوق', 'rep.incomplete': 'تطبيقات فقط',
  'rep.chartMonthly': 'الحصيلة الشهرية: نقدي وتطبيقات', 'rep.chartDaily': 'الحصيلة اليومية: نقدي وتطبيقات',
  'an.metric': 'المؤشر', 'm.total': 'الحصيلة الإجمالية', 'm.totalS': 'الإجمالي', 'm.cash': 'المبيعات النقدية', 'm.cashS': 'نقدي',
  'm.bank': 'المبيعات عبر التطبيقات', 'm.bankS': 'التطبيقات', 'm.compare': 'نقدي مقابل التطبيقات', 'm.compareS': 'مقارنة',
  'p.7': '7 أيام', 'p.14': '14 يومًا', 'p.30': '30 يومًا',
  'an.avgOf': 'المتوسط اليومي', 'an.bankDaysNote': '{n} يوم بلا تسجيل تطبيقات لم يُحتسب صفرًا', 'an.tapHint': 'المس نقطة لعرض اليوم',
  'an.weekday': 'المتوسط حسب يوم الأسبوع',
  'set.snapshot.before-upgrade': 'قبل الترقية إلى الإصدار 3.3',
});

Object.assign(fr, {
  'nav.banks': 'Applis',
  'banks.title': 'Applications bancaires', 'banks.subtitle': 'Indépendantes de la caisse et incluses dans la recette globale',
  'home.banks': 'Applications bancaires', 'home.banksNote': 'Indépendantes de la caisse et incluses dans la recette globale',
  'an.banksNote': 'Indépendantes de la caisse et incluses dans la recette globale',
  'banks.record': 'Saisir les encaissements', 'home.addBank': 'Saisir un encaissement',
  'banks.lastEntry': 'Dernière saisie', 'banks.none': 'Aucun encaissement saisi', 'banks.total': 'Total encaissé',
  'banks.saved': 'Encaissements enregistrés', 'banks.entryEdit': 'Modifier l’encaissement', 'banks.dayEntry': 'Encaissements du', 'banks.entries': 'Encaissements',
  'banks.deleteBody': 'L’application et ses {n} encaissements seront supprimés. Action irréversible.',
  'banks.daysRec': 'Jours saisis : {n}', 'banks.daysRecS': 'Jours saisis', 'banks.avgDay': 'Moyenne / jour',
  'banks.search': 'Rechercher une application', 'banks.sort': 'Tri', 'banks.sortAmount': 'Montant décroissant', 'banks.sortAmountAsc': 'Montant croissant',
  'banks.sortLast': 'Dernière saisie', 'banks.sortName': 'Nom', 'banks.sortNew': 'Plus récents', 'banks.sortOld': 'Plus anciens',
  'banks.withData': 'Avec saisies', 'banks.noMatch': 'Aucune application correspondante', 'banks.history': 'Historique',
  'an.banks': 'Applications bancaires', 'c.deleteQ': 'Supprimer cet encaissement ?',
  'gt.bank': 'Ventes par applications', 'gt.bankS': 'Applications', 'gt.bankShort': 'Applications', 'gt.bankTotal': 'Total des applications',
  'gt.note': 'Espèces + applications · pas un bénéfice net', 'gt.dist': 'Répartition : espèces / applications',
  'gt.formula': 'Recette globale = ventes en espèces + ventes par applications', 'gt.withBank': 'avec les applications',
  'home.status.done': 'Saisi', 'home.status.pending': 'Non saisi', 'home.lastTotal': 'Dernière recette saisie',
  'home.vsPrevShort': 'vs précédent', 'home.nDays': '{n} j', 'home.monthTotal': 'Total du mois', 'home.trend': 'Évolution de la recette',
  'home.todayAppsOnly': 'Encaissements des applications saisis aujourd’hui ({amount}) ; la caisse n’est pas encore saisie.',
  'home.appsMonth': 'Total {month}', 'home.noApps': 'Aucun encaissement ce mois',
  'col.app': 'Application', 'col.amount': 'Montant encaissé', 'col.noneDay': 'Aucun encaissement saisi pour ce jour',
  'col.notRecorded': 'Non saisi', 'col.notRecordedS': 'non saisi', 'col.editDay': 'Modifier les encaissements',
  'col.missing': 'Non saisies ce jour : {list}', 'col.appsPending': 'Applications non saisies',
  'col.multi': 'Plusieurs saisies ce jour (total {amount}). Modifiez-les depuis la page de l’application.',
  'col.hint': 'Laissez vide si non saisi ; tapez 0 si l’encaissement est réellement nul.',
  'col.clearTitle': 'Supprimer les encaissements vidés ?', 'col.clearBody': 'Vous avez vidé : {list} pour le {date}. Ces encaissements seront supprimés.',
  'col.nothing': 'Aucun changement', 'col.dateTaken': 'Cette application a déjà une saisie à cette date ({amount}). Modifiez-la plutôt que de créer un doublon.',
  'rv.title': 'Opérations à vérifier', 'rv.title1': 'Vérifier une opération',
  'rv.body': 'Opérations des versions précédentes (retrait, virement, remboursement…) ou doublons. Elles ne comptent pas tant qu’elles ne sont pas vérifiées : validez-les comme encaissement ou supprimez-les.',
  'rv.badge': '{n} à vérifier', 'rv.banner': '{n} anciennes opérations à vérifier, non comptées dans la recette.', 'rv.open': 'Vérifier',
  'rv.dayNote': '{n} opération(s) de ce jour à vérifier, non comptée(s).', 'rv.accept': 'Valider comme encaissement',
  'rv.why.dup': 'Identique à une autre saisie (même application, date et montant).', 'rv.why.old': 'Sa nature dans les versions précédentes n’indique pas clairement une vente.',
  'rv.what': 'Validez-la si c’est une vraie vente, sinon supprimez-la.',
  'rv.dupConfirm': 'Une autre saisie existe ce jour pour cette application ({amount}) ; les deux seront comptées. Confirmer ?',
  'rv.reportNote': '{n} opération(s) ancienne(s) ou en double, en attente de vérification, non comptée(s) dans ce rapport.',
  'ledger.incomplete': '{n} jour(s) avec applications sans caisse', 'ledger.avgTotal': 'Recette moyenne',
  'ledger.deleteBody2': 'La saisie de caisse de ce jour sera supprimée ; les encaissements des applications sont conservés. Exportez une sauvegarde au préalable.',
  'f.equation2': 'Ventes en espèces = caisse actuelle + dépenses − caisse précédente',
  'rep.noCash': 'Pas de saisie de caisse ce jour', 'rep.daysN': 'Jours saisis : {n}', 'rep.cashMove': 'Variation de caisse', 'rep.incomplete': 'Applis seules',
  'rep.chartMonthly': 'Recette mensuelle : espèces et applications', 'rep.chartDaily': 'Recette quotidienne : espèces et applications',
  'an.metric': 'Indicateur', 'm.total': 'Recette globale', 'm.totalS': 'Total', 'm.cash': 'Ventes en espèces', 'm.cashS': 'Espèces',
  'm.bank': 'Ventes par applications', 'm.bankS': 'Applis', 'm.compare': 'Espèces vs applications', 'm.compareS': 'Comparer',
  'p.7': '7 j', 'p.14': '14 j', 'p.30': '30 j',
  'an.avgOf': 'Moyenne quotidienne', 'an.bankDaysNote': '{n} jour(s) sans saisie d’applications, non comptés comme zéro', 'an.tapHint': 'Touchez un point pour le détail',
  'an.weekday': 'Moyenne par jour de la semaine',
  'set.snapshot.before-upgrade': 'Avant la mise à jour 3.3',
});

const DICTS = { ar, fr };
const MONTHS = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
};
const MONTHS_SHORT = {
  ar: MONTHS.ar,
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
};
const WEEKDAYS = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
};
const WEEKDAYS_SHORT = {
  ar: ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
  fr: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
};

let lang = 'ar';
export const getLang = () => lang;
export const isRTL = (l = lang) => l === 'ar';
export function setLang(l) {
  lang = DICTS[l] ? l : 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = isRTL() ? 'rtl' : 'ltr';
}

/** Translate with {param} interpolation. `l` forces a language (used by reports). */
/** Counted nouns. Arabic: [one, two, 3–10, 11+]; French: [one, many]. */
// ---------------- v3.4: staff (salaries, payments, advances) and partners (withdrawals only) ----------------
Object.assign(ar, {
  'staff.title': 'العمال', 'partners.title': 'الشركاء', 'partners.search': 'بحث باسم الشريك',
  'pp.month': 'الشهر', 'pp.prevMonth': 'الشهر السابق', 'pp.nextMonth': 'الشهر التالي', 'pp.monthSummary': 'ملخص الشهر',
  'pp.salaries': 'الرواتب', 'pp.totalSalaries': 'إجمالي الرواتب الشهرية', 'pp.salary': 'الراتب', 'pp.paid': 'المدفوع', 'pp.remaining': 'المتبقي',
  'pp.advance': 'السلفة', 'pp.advances': 'السلف', 'pp.payment': 'دفعة راتب', 'pp.payments': 'دفعات الراتب', 'pp.all': 'الكل',
  'pp.employeesN': '{n#emp}', 'pp.partnersN': '{n#partner}', 'pp.monthsN': '{n#month}', 'pp.withdrawalsN': '{n#wd}', 'pp.countN': '{n#op}',
  'pp.paidRatio': 'نسبة المدفوع', 'pp.teamPdf': 'تقرير رواتب العمال', 'pp.notThisMonth': 'عمال خارج هذا الشهر ({n})',
  'pp.status.full': 'مدفوع بالكامل', 'pp.status.partial': 'مدفوع جزئياً', 'pp.status.none': 'غير مدفوع', 'pp.statusH': 'الحالة',
  'pp.account': 'حساب العامل', 'pp.since': 'بدأ العمل', 'pp.startDate': 'تاريخ بدء العمل',
  'pp.addPayment': 'تسجيل دفعة راتب', 'pp.editPayment': 'تعديل دفعة الراتب', 'pp.addAdvance': 'تسجيل سلفة', 'pp.editAdvance': 'تعديل السلفة',
  'pp.payMonth': 'الشهر المرتبط بالدفعة', 'pp.payAll': 'تسديد كامل المتبقي', 'pp.advanceAmount': 'مبلغ السلفة',
  'pp.advanceHint': 'تُخصم السلفة من متبقي راتب شهر تاريخها.', 'pp.zero': 'أدخل مبلغًا أكبر من صفر',
  'pp.excess': 'المدفوع يتجاوز راتب هذا الشهر بـ {amount}.', 'pp.adjustNote': 'يشمل أثر عمليات قديمة (مستحق إضافي/خصم): {amount}. راجعها أدناه.',
  'pp.unpaidBefore': 'متبقٍ من أشهر سابقة غير مدفوع: {amount}. يظهر في أرشيف الأشهر ولا يُضاف إلى الشهر الحالي.',
  'pp.history': 'سجل العمليات', 'pp.forMonth': 'عن {m}', 'pp.archive': 'أرشيف الرواتب الشهرية',
  'pp.salaryFrom': 'يسري الراتب الجديد ابتداءً من', 'pp.salaryFromHint': 'الأشهر السابقة تحتفظ براتبها القديم.',
  'pp.dupTitle': 'عملية مطابقة موجودة', 'pp.dupBody': 'توجد عملية بنفس المبلغ ({amount}) والتاريخ ({date}). هل تريد حفظ هذه أيضًا؟', 'pp.dupSave': 'حفظ رغم ذلك',
  'pp.deleted': 'حُذفت العملية', 'pp.cantDelete': 'لا يمكن الحذف', 'pp.cantDeleteBody': 'لهذا العامل {n#op} محفوظة. لحماية السجلات المالية يمكن إيقافه بدل حذفه.',
  'pp.cantDeleteP': 'لهذا الشريك {n#op} محفوظة. احذف عملياته أولًا إن كنت متأكدًا.', 'pp.stop': 'إيقاف العامل', 'pp.deleteEmpty': 'لا توجد له أي عملية. لا يمكن التراجع.',
  'pp.reviewTitle': 'عمليات للمراجعة ({n})', 'pp.reviewBody': 'عمليات من الإصدارات السابقة أو مكررة. لم يتغير أثرها؛ اضغط عليها لتحويلها أو أرشفتها.',
  'pp.reason.old': 'نوع قديم', 'pp.reason.duplicate': 'مكررة؟', 'pp.reviewOne': 'مراجعة العملية', 'pp.archivedOne': 'عملية مؤرشفة',
  'pp.archived': 'العمليات المؤرشفة ({n})', 'pp.archive1': 'أرشفة', 'pp.restore': 'استعادة', 'pp.notDup': 'ليست مكررة',
  'pp.archiveBody': 'ستبقى العملية محفوظة في البيانات والنسخ الاحتياطية، لكنها لن تدخل في المجاميع. يمكن استعادتها لاحقًا.',
  'pp.archivedHint': 'هذه العملية محفوظة ولا تدخل في المجاميع. الاستعادة تعيد أثرها.',
  'pp.convertBody': 'سيتغير نوع العملية وأثرها في الحساب. يُحفظ نوعها الأصلي للرجوع إليه.',
  'pp.toPayment': 'تحويل إلى دفعة راتب', 'pp.toAdvance': 'تحويل إلى سلفة', 'pp.toWithdrawal': 'اعتبارها سحبًا',
  'pp.legacyHint.bonus': 'مستحق إضافي من إصدار سابق: يزيد راتب شهره ما دام غير مؤرشف.',
  'pp.legacyHint.deduction': 'خصم من إصدار سابق: يُنقص راتب شهره ما دام غير مؤرشف.',
  'pp.legacyHint.settlement': 'تسوية نقدية من إصدار سابق: تُحتسب كمبلغ مدفوع. يمكن تحويلها إلى دفعة راتب.',
  'pp.dupHint': 'توجد عملية أخرى بنفس النوع والمبلغ والتاريخ. كلتاهما محسوبتان الآن. إن كانت تكرارًا أرشفها، وإلا فأكّد أنها ليست مكررة.',
  'pp.pLegacyHint': 'عملية من إصدار سابق ليست سحبًا: لا تدخل في مجموع المسحوبات. اعتبرها سحبًا إن كانت كذلك، أو أرشفها.',
  'pp.monthWithdrawals': 'مسحوبات الشركاء في الشهر', 'pp.opsN': 'عدد العمليات', 'pp.partnersPdf': 'تقرير مسحوبات الشركاء',
  'pp.pAccount': 'حساب الشريك', 'pp.totalWithdrawals': 'إجمالي المسحوبات', 'pp.addWithdrawal': 'تسجيل سحب', 'pp.editWithdrawal': 'تعديل السحب',
  'pp.wdPdf': 'كشف المسحوبات PDF', 'pp.wdStatement': 'كشف المسحوبات', 'pp.adjustNoteTeam': 'المتبقي يشمل أثر عمليات قديمة (مستحق إضافي/خصم) قيد المراجعة: {amount}.', 'pp.wdHistory': 'سجل المسحوبات', 'pp.wdAmount': 'مبلغ السحب', 'pp.withdrawal': 'سحب',
  'pp.noWithdrawals': 'لا توجد مسحوبات في هذه الفترة', 'pp.partnersH': 'الشركاء', 'pp.withdrawalsH': 'المسحوبات',
  'ph.title': 'الصورة (اختيارية)', 'ph.add': 'إضافة صورة', 'ph.change': 'تغيير الصورة', 'ph.hint': 'PNG أو JPG أو WEBP · تُصغَّر تلقائيًا', 'ph.removed': 'ستُزال الصورة عند الحفظ', 'ph.ready': 'الصورة جاهزة ({kb} ك.ب)',
  'rep.empStatement': 'كشف العامل',
});
Object.assign(fr, {
  'staff.title': 'Employés', 'partners.title': 'Associés', 'partners.search': 'Rechercher un associé',
  'pp.month': 'Mois', 'pp.prevMonth': 'Mois précédent', 'pp.nextMonth': 'Mois suivant', 'pp.monthSummary': 'Résumé du mois',
  'pp.salaries': 'Salaires', 'pp.totalSalaries': 'Total des salaires du mois', 'pp.salary': 'Salaire', 'pp.paid': 'Payé', 'pp.remaining': 'Reste',
  'pp.advance': 'Avance', 'pp.advances': 'Avances', 'pp.payment': 'Paiement de salaire', 'pp.payments': 'Paiements de salaire', 'pp.all': 'Tout',
  'pp.employeesN': '{n#emp}', 'pp.partnersN': '{n#partner}', 'pp.monthsN': '{n#month}', 'pp.withdrawalsN': '{n#wd}', 'pp.countN': '{n#op}',
  'pp.paidRatio': 'Part payée', 'pp.teamPdf': 'Rapport des salaires', 'pp.notThisMonth': 'Hors de ce mois ({n})',
  'pp.status.full': 'Payé en totalité', 'pp.status.partial': 'Payé en partie', 'pp.status.none': 'Non payé', 'pp.statusH': 'État',
  'pp.account': 'Compte de l’employé', 'pp.since': 'Depuis le', 'pp.startDate': 'Date d’embauche',
  'pp.addPayment': 'Payer le salaire', 'pp.editPayment': 'Modifier le paiement', 'pp.addAdvance': 'Nouvelle avance', 'pp.editAdvance': 'Modifier l’avance',
  'pp.payMonth': 'Mois concerné', 'pp.payAll': 'Solder le reste', 'pp.advanceAmount': 'Montant de l’avance',
  'pp.advanceHint': 'L’avance est déduite du reste du salaire du mois de sa date.', 'pp.zero': 'Saisissez un montant supérieur à zéro',
  'pp.excess': 'Le payé dépasse le salaire du mois de {amount}.', 'pp.adjustNote': 'Inclut l’effet d’anciennes opérations (prime/retenue) : {amount}. À revoir ci-dessous.',
  'pp.unpaidBefore': 'Reste impayé des mois précédents : {amount}. Visible dans l’archive, non ajouté au mois en cours.',
  'pp.history': 'Historique des opérations', 'pp.forMonth': 'pour {m}', 'pp.archive': 'Archive mensuelle des salaires',
  'pp.salaryFrom': 'Nouveau salaire applicable à partir de', 'pp.salaryFromHint': 'Les mois précédents gardent l’ancien salaire.',
  'pp.dupTitle': 'Opération identique existante', 'pp.dupBody': 'Une opération du même montant ({amount}) et de la même date ({date}) existe déjà. Enregistrer quand même ?', 'pp.dupSave': 'Enregistrer quand même',
  'pp.deleted': 'Opération supprimée', 'pp.cantDelete': 'Suppression impossible', 'pp.cantDeleteBody': 'Cet employé a {n#op} enregistrées. Pour protéger l’historique financier, il peut être désactivé au lieu d’être supprimé.',
  'pp.cantDeleteP': 'Cet associé a {n#op} enregistrées. Supprimez d’abord ses opérations si vous êtes sûr.', 'pp.stop': 'Désactiver l’employé', 'pp.deleteEmpty': 'Aucune opération enregistrée. Action irréversible.',
  'pp.reviewTitle': 'Opérations à revoir ({n})', 'pp.reviewBody': 'Opérations d’une version précédente ou en double. Leur effet n’a pas changé ; touchez-les pour les convertir ou les archiver.',
  'pp.reason.old': 'Ancien type', 'pp.reason.duplicate': 'Doublon ?', 'pp.reviewOne': 'Revoir l’opération', 'pp.archivedOne': 'Opération archivée',
  'pp.archived': 'Opérations archivées ({n})', 'pp.archive1': 'Archiver', 'pp.restore': 'Restaurer', 'pp.notDup': 'Pas un doublon',
  'pp.archiveBody': 'L’opération reste dans les données et les sauvegardes, mais n’entre plus dans les totaux. Elle peut être restaurée.',
  'pp.archivedHint': 'Opération conservée, hors des totaux. La restaurer rétablit son effet.',
  'pp.convertBody': 'Le type de l’opération et son effet vont changer. Le type d’origine est conservé.',
  'pp.toPayment': 'Convertir en paiement', 'pp.toAdvance': 'Convertir en avance', 'pp.toWithdrawal': 'Compter comme retrait',
  'pp.legacyHint.bonus': 'Prime d’une version précédente : augmente le salaire de son mois tant qu’elle n’est pas archivée.',
  'pp.legacyHint.deduction': 'Retenue d’une version précédente : réduit le salaire de son mois tant qu’elle n’est pas archivée.',
  'pp.legacyHint.settlement': 'Règlement d’une version précédente : compté comme payé. Peut être converti en paiement.',
  'pp.dupHint': 'Une autre opération a le même type, montant et date. Les deux sont comptées. Archivez celle-ci si c’est un doublon, sinon confirmez.',
  'pp.pLegacyHint': 'Opération d’une version précédente qui n’est pas un retrait : elle n’entre pas dans le total. Comptez-la comme retrait si c’en est un, ou archivez-la.',
  'pp.monthWithdrawals': 'Retraits des associés du mois', 'pp.opsN': 'Opérations', 'pp.partnersPdf': 'Rapport des retraits',
  'pp.pAccount': 'Compte de l’associé', 'pp.totalWithdrawals': 'Total des retraits', 'pp.addWithdrawal': 'Nouveau retrait', 'pp.editWithdrawal': 'Modifier le retrait',
  'pp.wdPdf': 'Relevé des retraits PDF', 'pp.wdStatement': 'Relevé des retraits', 'pp.adjustNoteTeam': 'Le reste inclut l’effet d’anciennes opérations (prime/retenue) à revoir : {amount}.', 'pp.wdHistory': 'Historique des retraits', 'pp.wdAmount': 'Montant du retrait', 'pp.withdrawal': 'Retrait',
  'pp.noWithdrawals': 'Aucun retrait sur cette période', 'pp.partnersH': 'Associés', 'pp.withdrawalsH': 'Retraits',
  'ph.title': 'Photo (facultative)', 'ph.add': 'Ajouter une photo', 'ph.change': 'Changer la photo', 'ph.hint': 'PNG, JPG ou WEBP · réduite automatiquement', 'ph.removed': 'La photo sera retirée à l’enregistrement', 'ph.ready': 'Photo prête ({kb} Ko)',
  'rep.empStatement': 'Relevé de l’employé',
});

const PLURALS = {
  ar: {
    day: ['يوم واحد', 'يومان', 'أيام', 'يوم'],
    entry: ['حركة واحدة', 'حركتان', 'حركات', 'حركة'],
    op: ['عملية واحدة', 'عمليتان', 'عمليات', 'عملية'],
    emp: ['عامل واحد', 'عاملان', 'عمال', 'عاملًا'],
    partner: ['شريك واحد', 'شريكان', 'شركاء', 'شريكًا'],
    month: ['شهر واحد', 'شهران', 'أشهر', 'شهرًا'],
    wd: ['سحب واحد', 'سحبان', 'سحوبات', 'سحبًا'],
  },
  fr: {
    day: ['jour', 'jours'], entry: ['opération', 'opérations'], op: ['opération', 'opérations'],
    emp: ['employé', 'employés'], partner: ['associé', 'associés'], month: ['mois', 'mois'], wd: ['retrait', 'retraits'],
  },
};
export function plural(n, word, l = lang) {
  const forms = PLURALS[l]?.[word];
  if (!forms) return String(n);
  if (l === 'ar') {
    const m = Math.abs(n) % 100;
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    return `${n} ${m >= 3 && m <= 10 || n === 0 ? forms[2] : forms[3]}`;
  }
  return `${n} ${Math.abs(n) <= 1 ? forms[0] : forms[1]}`;
}

export function t(key, params, l = lang) {
  let s = DICTS[l]?.[key] ?? DICTS.ar[key] ?? key;
  if (params) {
    s = s.replace(/\{(\w+)#(\w+)\}/g, (_, k, w) => plural(Number(params[k] ?? 0), w, l));
    s = s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  }
  return s;
}

export function monthName(m1, l = lang, short = false) {
  return (short ? MONTHS_SHORT : MONTHS)[l][m1 - 1];
}
export function weekdayName(wd, l = lang, short = false) {
  return (short ? WEEKDAYS_SHORT : WEEKDAYS)[l][wd];
}

/** "الخميس 11 ديسمبر 2026" / "jeudi 11 décembre 2026" */
export function fmtDate(iso, { weekday = false, year = true, short = false } = {}, l = lang) {
  if (!iso) return '—';
  const d = parseISO(iso);
  const parts = [];
  if (weekday) parts.push(weekdayName(d.getUTCDay(), l, short));
  parts.push(String(d.getUTCDate()));
  parts.push(monthName(d.getUTCMonth() + 1, l, short));
  if (year) parts.push(String(d.getUTCFullYear()));
  return parts.join(' ');
}

/** "ديسمبر 2026" */
export function fmtMonth(key, l = lang, short = false) {
  const [y, m] = key.split('-').map(Number);
  return `${monthName(m, l, short)} ${y}`;
}

export function fmtDateTime(isoString, l = lang) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${fmtDate(iso, {}, l)} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function currency() {
  return globalThis.__currency || 'MRU';
}
