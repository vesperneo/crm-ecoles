import 'package:flutter/widgets.dart';

enum AppLanguage { fr, ar }

enum Str {
  // App
  appName,
  tagline,
  // Common
  loading,
  retry,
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
}

const Map<Str, String> frStrings = {
  Str.appName: 'CRM Écoles',
  Str.tagline: 'Admissions, scolarité et communication avec les parents',
  Str.loading: 'Chargement…',
  Str.retry: 'Réessayer',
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
};

const Map<Str, String> arStrings = {
  Str.appName: 'نظام إدارة المدارس',
  Str.tagline: 'القبول والدراسة والتواصل مع أولياء الأمور',
  Str.loading: 'جارٍ التحميل…',
  Str.retry: 'إعادة المحاولة',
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
}