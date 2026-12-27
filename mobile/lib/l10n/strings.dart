import 'package:flutter/widgets.dart';

enum AppLanguage { fr, ar }

enum Str {
  // App
  appName,
  tagline,
  // Common
  loading,
  retry,
  select,
  languageFr,
  languageAr,
  errorGeneric,
  // Configuration
  configMissingTitle,
  configMissingBody,
  // Login
  loginTitle,
  loginSubtitle,
  email,
  password,
  loginSubmit,
  loginSubmitting,
  loginInvalid,
  loginGenericError,
  invalidEmail,
  fieldRequired,
  // Schools
  schoolsTitle,
  schoolsSubtitle,
  schoolsLoading,
  schoolsEmpty,
  // Home
  homeRolesTitle,
  homeSpacesTitle,
  spaceTeacher,
  spaceChildren,
  spaceSelf,
  spaceWebOnly,
  homeSwitchSchool,
  homeLogout,
  // Roles
  roleDirection,
  roleSecretariat,
  roleComptable,
  roleEnseignant,
  roleParent,
  roleEleve,
  // Children / self
  noChildren,
  selfNotFound,
  // Student progress
  absencesTitle,
  gradesTitle,
  homeworkTitle,
  bulletinTitle,
  absent,
  justified,
  noAbsences,
  noGrades,
  noHomework,
  coefficientLabel,
  notesWord,
  semester1,
  semester2,
  dueLabel,
  noDueDate,
  bulletinSubjects,
  bulletinOverall,
  bulletinAbsences,
  bulletinTotal,
  bulletinJustified,
  bulletinNoGrades,
  bulletinNoYear,
  semester,
  // Timetable
  timetableTitle,
  timetableNoEntries,
  timetablePeriod,
  dayMonday,
  dayTuesday,
  dayWednesday,
  dayThursday,
  dayFriday,
  daySaturday,
  // Maternelle assessment
  maternelleNoCompetencies,
  maternelleSelectStudent,
  maternelleSave,
  maternelleSaved,
  levelNa,
  levelEca,
  levelA,
  // Maternelle parent view (lot 11d)
  competenciesTitle,
  levelNotAssessed,
  bulletinCompetencies,
  // Notifications (lot 14)
  notificationsTitle,
  notificationsEmpty,
  notificationsMarkAll,
  notificationsUnread,
  notificationsTapHint,
  typeAnnouncement,
  typeBulletinValidated,
  typePaymentRecorded,
  // Teacher workspace
  teacherClassesTitle,
  noClasses,
  classField,
  studentField,
  date,
  pickDate,
  saveAttendance,
  saving,
  attendanceSaved,
  gradeSubject,
  gradeValue,
  gradeInvalidValue,
  gradeInvalidCoefficient,
  saveGrade,
  gradeSaved,
  recentGrades,
  newHomework,
  titleField,
  descriptionField,
  createHomework,
  homeworkSaved,
  noStudents,
}

const Map<Str, String> frStrings = {
  Str.appName: 'CRM Écoles',
  Str.tagline: 'Admissions, scolarité et communication avec les parents',
  Str.loading: 'Chargement…',
  Str.retry: 'Réessayer',
  Str.select: 'Sélectionner…',
  Str.languageFr: 'Français',
  Str.languageAr: 'العربية',
  Str.errorGeneric: 'Une erreur est survenue.',
  Str.configMissingTitle: 'Configuration manquante',
  Str.configMissingBody:
      "L'application n'est pas configurée. Construisez-la avec "
      '--dart-define-from-file=env.json (voir env.example.json).',
  Str.loginTitle: 'Connexion',
  Str.loginSubtitle: "Accédez à l'espace de votre école",
  Str.email: 'Adresse e-mail',
  Str.password: 'Mot de passe',
  Str.loginSubmit: 'Se connecter',
  Str.loginSubmitting: 'Connexion en cours…',
  Str.loginInvalid: 'E-mail ou mot de passe incorrect.',
  Str.loginGenericError: 'Une erreur est survenue. Veuillez réessayer.',
  Str.invalidEmail: 'Adresse e-mail invalide.',
  Str.fieldRequired: 'Ce champ est obligatoire.',
  Str.schoolsTitle: 'Mes écoles',
  Str.schoolsSubtitle: 'Choisissez une école pour continuer',
  Str.schoolsLoading: 'Chargement des écoles…',
  Str.schoolsEmpty: "Aucune école n'est liée à ce compte",
  Str.homeRolesTitle: 'Vos rôles dans cette école',
  Str.homeSpacesTitle: 'Vos espaces',
  Str.spaceTeacher: 'Espace enseignant',
  Str.spaceChildren: 'Mes enfants',
  Str.spaceSelf: 'Ma scolarité',
  Str.spaceWebOnly: 'Les espaces de gestion sont disponibles sur le web.',
  Str.homeSwitchSchool: "Changer d'école",
  Str.homeLogout: 'Se déconnecter',
  Str.roleDirection: 'Direction',
  Str.roleSecretariat: 'Secrétariat',
  Str.roleComptable: 'Comptable',
  Str.roleEnseignant: 'Enseignant',
  Str.roleParent: 'Parent',
  Str.roleEleve: 'Élève',
  Str.noChildren: 'Aucun enfant.',
  Str.selfNotFound: 'Aucun dossier élève pour ce compte.',
  Str.absencesTitle: 'Absences',
  Str.gradesTitle: 'Notes',
  Str.homeworkTitle: 'Devoirs',
  Str.bulletinTitle: 'Bulletin',
  Str.absent: 'Absent',
  Str.justified: 'Justifié',
  Str.noAbsences: 'Aucune absence.',
  Str.noGrades: 'Aucune note.',
  Str.noHomework: 'Aucun devoir.',
  Str.coefficientLabel: 'Coef.',
  Str.notesWord: 'notes',
  Str.semester1: 'Semestre 1',
  Str.semester2: 'Semestre 2',
  Str.dueLabel: 'À rendre pour le',
  Str.noDueDate: "Pas d'échéance",
  Str.bulletinSubjects: 'Notes par matière',
  Str.bulletinOverall: 'Moyenne générale',
  Str.bulletinAbsences: 'Absences',
  Str.bulletinTotal: 'Total',
  Str.bulletinJustified: 'Justifiées',
  Str.bulletinNoGrades: 'Aucune note pour ce semestre.',
  Str.bulletinNoYear: 'Aucune année scolaire en cours pour cette école.',
  Str.semester: 'Semestre',
  Str.timetableTitle: 'Emploi du temps',
  Str.timetableNoEntries: 'Aucun emploi du temps.',
  Str.timetablePeriod: 'Période',
  Str.dayMonday: 'Lundi',
  Str.dayTuesday: 'Mardi',
  Str.dayWednesday: 'Mercredi',
  Str.dayThursday: 'Jeudi',
  Str.dayFriday: 'Vendredi',
  Str.daySaturday: 'Samedi',
  Str.maternelleNoCompetencies:
      'Aucune compétence active. Initialisez le catalogue depuis le web.',
  Str.maternelleSelectStudent: 'Sélectionnez un élève.',
  Str.maternelleSave: 'Enregistrer les évaluations',
  Str.maternelleSaved: 'Évaluations enregistrées.',
  Str.levelNa: 'Non acquis',
  Str.levelEca: 'En cours',
  Str.levelA: 'Acquis',
  Str.competenciesTitle: 'Compétences',
  Str.levelNotAssessed: 'Non évalué',
  Str.bulletinCompetencies: 'Compétences par domaine',
  Str.notificationsTitle: 'Notifications',
  Str.notificationsEmpty: 'Aucune notification.',
  Str.notificationsMarkAll: 'Tout marquer lu',
  Str.notificationsUnread: 'Non lue',
  Str.notificationsTapHint:
      'Touchez une notification pour la marquer comme lue.',
  Str.typeAnnouncement: 'Annonce',
  Str.typeBulletinValidated: 'Bulletin validé',
  Str.typePaymentRecorded: 'Paiement',
  Str.teacherClassesTitle: 'Classes',
  Str.noClasses: 'Aucune classe.',
  Str.classField: 'Classe',
  Str.studentField: 'Élève',
  Str.date: 'Date',
  Str.pickDate: 'Choisissez une date.',
  Str.saveAttendance: 'Enregistrer les absences',
  Str.saving: 'Enregistrement…',
  Str.attendanceSaved: 'Absences enregistrées.',
  Str.gradeSubject: 'Matière',
  Str.gradeValue: 'Note / 20',
  Str.gradeInvalidValue: 'Note entre 0 et 20.',
  Str.gradeInvalidCoefficient: 'Coefficient invalide.',
  Str.saveGrade: 'Enregistrer la note',
  Str.gradeSaved: 'Note enregistrée.',
  Str.recentGrades: 'Notes récentes',
  Str.newHomework: 'Nouveau devoir',
  Str.titleField: 'Titre',
  Str.descriptionField: 'Description',
  Str.createHomework: 'Créer le devoir',
  Str.homeworkSaved: 'Devoir créé.',
  Str.noStudents: 'Aucun élève inscrit.',
};

const Map<Str, String> arStrings = {
  Str.appName: 'نظام إدارة المدارس',
  Str.tagline: 'القبول والدراسة والتواصل مع أولياء الأمور',
  Str.loading: 'جارٍ التحميل…',
  Str.retry: 'إعادة المحاولة',
  Str.select: 'اختر…',
  Str.languageFr: 'Français',
  Str.languageAr: 'العربية',
  Str.errorGeneric: 'حدث خطأ.',
  Str.configMissingTitle: 'التهيئة ناقصة',
  Str.configMissingBody:
      'التطبيق غير مُهيّأ. ابنوه باستخدام --dart-define-from-file=env.json '
      '(انظروا env.example.json).',
  Str.loginTitle: 'تسجيل الدخول',
  Str.loginSubtitle: 'ادخلوا إلى مساحة مدرستكم',
  Str.email: 'البريد الإلكتروني',
  Str.password: 'كلمة المرور',
  Str.loginSubmit: 'دخول',
  Str.loginSubmitting: 'جارٍ تسجيل الدخول…',
  Str.loginInvalid: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  Str.loginGenericError: 'حدث خطأ. يرجى المحاولة مرة أخرى.',
  Str.invalidEmail: 'بريد إلكتروني غير صالح.',
  Str.fieldRequired: 'هذا الحقل إلزامي.',
  Str.schoolsTitle: 'مدارسي',
  Str.schoolsSubtitle: 'اختاروا مدرسة للمتابعة',
  Str.schoolsLoading: 'جارٍ تحميل المدارس…',
  Str.schoolsEmpty: 'لا توجد مدرسة مرتبطة بهذا الحساب',
  Str.homeRolesTitle: 'أدواركم في هذه المدرسة',
  Str.homeSpacesTitle: 'مساحاتكم',
  Str.spaceTeacher: 'مساحة الأستاذ',
  Str.spaceChildren: 'أطفالي',
  Str.spaceSelf: 'دراسي',
  Str.spaceWebOnly: 'مساحات التسيير متوفرة على الويب.',
  Str.homeSwitchSchool: 'تغيير المدرسة',
  Str.homeLogout: 'تسجيل الخروج',
  Str.roleDirection: 'الإدارة',
  Str.roleSecretariat: 'السكرتارية',
  Str.roleComptable: 'المحاسبة',
  Str.roleEnseignant: 'الأستاذ',
  Str.roleParent: 'ولي الأمر',
  Str.roleEleve: 'التلميذ',
  Str.noChildren: 'لا يوجد أبناء.',
  Str.selfNotFound: 'لا يوجد ملف تلميذ لهذا الحساب.',
  Str.absencesTitle: 'الغيابات',
  Str.gradesTitle: 'النقط',
  Str.homeworkTitle: 'الواجبات',
  Str.bulletinTitle: 'كشف النقط',
  Str.absent: 'غائب',
  Str.justified: 'مبرَّر',
  Str.noAbsences: 'لا توجد غيابات.',
  Str.noGrades: 'لا توجد نقط.',
  Str.noHomework: 'لا توجد واجبات.',
  Str.coefficientLabel: 'المعامل',
  Str.notesWord: 'نقط',
  Str.semester1: 'الدورة الأولى',
  Str.semester2: 'الدورة الثانية',
  Str.dueLabel: 'التسليم في',
  Str.noDueDate: 'بدون أجل',
  Str.bulletinSubjects: 'النقط حسب المادة',
  Str.bulletinOverall: 'المعدل العام',
  Str.bulletinAbsences: 'الغيابات',
  Str.bulletinTotal: 'المجموع',
  Str.bulletinJustified: 'المبرَّرة',
  Str.bulletinNoGrades: 'لا توجد نقط في هذه الدورة.',
  Str.bulletinNoYear: 'لا توجد سنة دراسية الحالية في هذه المدرسة.',
  Str.semester: 'الدورة',
  Str.timetableTitle: 'الجدول الزمني',
  Str.timetableNoEntries: 'لا يوجد جدول زمني.',
  Str.timetablePeriod: 'الفترة',
  Str.dayMonday: 'الاثنين',
  Str.dayTuesday: 'الثلاثاء',
  Str.dayWednesday: 'الأربعاء',
  Str.dayThursday: 'الخميس',
  Str.dayFriday: 'الجمعة',
  Str.daySaturday: 'السبت',
  Str.maternelleNoCompetencies: 'لا توجد كفاءات نشطة. هيّئ الكتالوج من الويب.',
  Str.maternelleSelectStudent: 'اختر تلميذًا.',
  Str.maternelleSave: 'حفظ التقييمات',
  Str.maternelleSaved: 'تم حفظ التقييمات.',
  Str.levelNa: 'غير مُتَحقَّق',
  Str.levelEca: 'في طور الاكتساب',
  Str.levelA: 'مُتَحقَّق',
  Str.competenciesTitle: 'الكفاءات',
  Str.levelNotAssessed: 'غير مُقيَّم',
  Str.bulletinCompetencies: 'الكفاءات حسب المجال',
  Str.notificationsTitle: 'الإشعارات',
  Str.notificationsEmpty: 'لا توجد إشعارات.',
  Str.notificationsMarkAll: 'تعليم الكل كمقروء',
  Str.notificationsUnread: 'غير مقروء',
  Str.notificationsTapHint: 'المس إشعارًا لتعليمه كمقروء.',
  Str.typeAnnouncement: 'إعلان',
  Str.typeBulletinValidated: 'كشف نقط مصادَق عليه',
  Str.typePaymentRecorded: 'مدفوع',
  Str.teacherClassesTitle: 'الأقسام',
  Str.noClasses: 'لا توجد أقسام.',
  Str.classField: 'القسم',
  Str.studentField: 'التلميذ',
  Str.date: 'التاريخ',
  Str.pickDate: 'اختاروا تاريخًا.',
  Str.saveAttendance: 'تسجيل الغيابات',
  Str.saving: 'جارٍ التسجيل…',
  Str.attendanceSaved: 'تم تسجيل الغيابات.',
  Str.gradeSubject: 'المادة',
  Str.gradeValue: 'النقطة / 20',
  Str.gradeInvalidValue: 'النقطة بين 0 و 20.',
  Str.gradeInvalidCoefficient: 'معامل غير صالح.',
  Str.saveGrade: 'تسجيل النقطة',
  Str.gradeSaved: 'تم تسجيل النقطة.',
  Str.recentGrades: 'النقط الأخيرة',
  Str.newHomework: 'واجب جديد',
  Str.titleField: 'العنوان',
  Str.descriptionField: 'الوصف',
  Str.createHomework: 'إنشاء الواجب',
  Str.homeworkSaved: 'تم إنشاء الواجب.',
  Str.noStudents: 'لا يوجد تلاميذ مسجلون.',
};

/// Typed string table for the app, mirroring the web `messages/*.json`
/// vocabulary. Keys are the [Str] enum: parity between languages is a
/// compile-time + test invariant.
class Strings {
  const Strings(this.language);

  final AppLanguage language;

  bool get isRtl => language == AppLanguage.ar;

  Locale get locale => Locale(language.name);

  String t(Str key) =>
      (language == AppLanguage.ar ? arStrings : frStrings)[key] ?? key.name;

  String roleLabel(String role) {
    switch (role) {
      case 'direction':
        return t(Str.roleDirection);
      case 'secretariat':
        return t(Str.roleSecretariat);
      case 'comptable':
        return t(Str.roleComptable);
      case 'enseignant':
        return t(Str.roleEnseignant);
      case 'parent':
        return t(Str.roleParent);
      case 'eleve':
        return t(Str.roleEleve);
      default:
        return role;
    }
  }

  /// Day name for `day_of_week` (1=Monday … 6=Saturday).
  String dayLabel(int day) {
    switch (day) {
      case 1:
        return t(Str.dayMonday);
      case 2:
        return t(Str.dayTuesday);
      case 3:
        return t(Str.dayWednesday);
      case 4:
        return t(Str.dayThursday);
      case 5:
        return t(Str.dayFriday);
      case 6:
        return t(Str.daySaturday);
      default:
        return '';
    }
  }
}