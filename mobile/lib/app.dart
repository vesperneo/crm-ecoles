import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'data/auth_service.dart';
import 'data/messaging_repository.dart';
import 'data/notification_repository.dart';
import 'data/school_repository.dart';
import 'data/student_progress_repository.dart';
import 'data/teacher_repository.dart';
import 'l10n/strings.dart';
import 'screens/children_screen.dart';
import 'screens/config_missing_screen.dart';
import 'screens/home_screen.dart';
import 'screens/language_toggle_button.dart';
import 'screens/login_screen.dart';
import 'screens/messages_screen.dart';
import 'screens/notifications_screen.dart';
import 'screens/school_picker_screen.dart';
import 'screens/student_progress_screen.dart';
import 'screens/teacher_classes_screen.dart';
import 'state/auth_controller.dart';
import 'state/language_controller.dart';
import 'state/school_selection_controller.dart';
import 'theme/app_theme.dart';

/// App root: wires Supabase (when configured), language, auth and the
/// selected school, then routes: config missing → login → school gate →
/// home.
class CrmEcolesRoot extends StatefulWidget {
  const CrmEcolesRoot({super.key, this.supabaseClient});

  final SupabaseClient? supabaseClient;

  @override
  State<CrmEcolesRoot> createState() => _CrmEcolesRootState();
}

class _CrmEcolesRootState extends State<CrmEcolesRoot> {
  final LanguageController _language = LanguageController();
  final SchoolSelectionController _selection = SchoolSelectionController();

  AuthController? _auth;
  SchoolRepository? _schools;
  StudentProgressRepository? _progress;
  TeacherRepository? _teacher;
  NotificationRepository? _notifications;
  MessagingRepository? _messaging;

  @override
  void initState() {
    super.initState();
    final client = widget.supabaseClient;
    if (client != null) {
      _auth = AuthController(SupabaseAuthService(client));
      _schools = SupabaseSchoolRepository(client);
      _progress = SupabaseStudentProgressRepository(client);
      _teacher = SupabaseTeacherRepository(client);
      _notifications = SupabaseNotificationRepository(client);
      _messaging = SupabaseMessagingRepository(client);
    }
  }

  @override
  void dispose() {
    _auth?.dispose();
    _language.dispose();
    _selection.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: _language),
        ChangeNotifierProvider.value(value: _selection),
        if (_auth != null) ChangeNotifierProvider.value(value: _auth!),
        if (_progress != null)
          Provider<StudentProgressRepository>.value(value: _progress!),
        if (_teacher != null)
          Provider<TeacherRepository>.value(value: _teacher!),
        if (_notifications != null)
          Provider<NotificationRepository>.value(value: _notifications!),
        if (_messaging != null)
          Provider<MessagingRepository>.value(value: _messaging!),
      ],
      child: Consumer<LanguageController>(
        builder: (context, language, _) {
          final strings = language.strings;
          return Consumer<SchoolSelectionController>(
            builder: (context, selection, _) {
              return MaterialApp(
                title: strings.t(Str.appName),
                theme: buildAppTheme(
                  primaryColor: parseColorHex(selection.selected?.primaryColor),
                ),
                locale: strings.locale,
                supportedLocales: const [Locale('fr'), Locale('ar')],
                // Covers Material, widgets and Cupertino localizations.
                localizationsDelegates: GlobalMaterialLocalizations.delegates,
                home: Directionality(
                  textDirection: strings.isRtl
                      ? TextDirection.rtl
                      : TextDirection.ltr,
                  child: _gate(strings),
                ),
              );
            },
          );
        },
      ),
    );
  }

  Widget _gate(Strings strings) {
    final auth = _auth;
    final schools = _schools;
    if (auth == null || schools == null) {
      return ConfigMissingScreen(strings: strings);
    }

    return Consumer<AuthController>(
      builder: (context, authController, _) {
        switch (authController.status) {
          case AuthStatus.loading:
            return const _SplashScreen();
          case AuthStatus.signedOut:
            return LoginScreen(
              auth: authController,
              language: _language,
              strings: strings,
            );
          case AuthStatus.signedIn:
            final session = authController.session;
            if (session == null) return const _SplashScreen();
            return SchoolGate(
              userId: session.userId,
              repository: schools,
              selection: _selection,
              auth: authController,
              language: _language,
            );
        }
      },
    );
  }
}

/// Loads the user's schools (RLS: own memberships only) and routes between
/// empty state, picker and home.
class SchoolGate extends StatefulWidget {
  const SchoolGate({
    super.key,
    required this.userId,
    required this.repository,
    required this.selection,
    required this.auth,
    required this.language,
  });

  final String userId;
  final SchoolRepository repository;
  final SchoolSelectionController selection;
  final AuthController auth;
  final LanguageController language;

  @override
  State<SchoolGate> createState() => _SchoolGateState();
}

class _SchoolGateState extends State<SchoolGate> {
  List<SchoolSummary>? _schools;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _schools = null;
      _failed = false;
    });
    try {
      final schools = await widget.repository.listMySchools(widget.userId);
      if (mounted) {
        setState(() => _schools = schools);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _failed = true);
      }
    }
  }

  Future<void> _openSelf(
    BuildContext context,
    String schoolId,
    Strings strings,
  ) async {
    final session = widget.auth.session;
    if (session == null) return;

    final repository = context.read<StudentProgressRepository>();
    final self = await repository.findSelf(schoolId, session.userId);
    if (!context.mounted) return;

    if (self == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(strings.t(Str.selfNotFound))),
      );
      return;
    }

    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => StudentProgressScreen(student: self),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = widget.language.strings;

    return Consumer<SchoolSelectionController>(
      builder: (context, selection, _) {
        final selected = selection.selected;
        if (selected != null) {
          return HomeScreen(
            school: selected,
            strings: strings,
            language: widget.language,
            auth: widget.auth,
            onSwitchSchool: selection.clear,
            onOpenChildren: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ChildrenScreen()),
              );
            },
            onOpenSelf: () => _openSelf(context, selected.id, strings),
            onOpenTeacher: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const TeacherClassesScreen(),
                ),
              );
            },
            onOpenNotifications: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const NotificationsScreen(),
                ),
              );
            },
            onOpenMessages: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const MessagesScreen()),
              );
            },
          );
        }

        if (_failed) {
          return _MessageScreen(
            strings: strings,
            language: widget.language,
            message: strings.t(Str.errorGeneric),
            actionLabel: strings.t(Str.retry),
            onAction: _load,
            onLogout: widget.auth.signOut,
          );
        }

        if (_schools == null) {
          return _LoadingScreen(strings: strings);
        }

        if (_schools!.isEmpty) {
          return _MessageScreen(
            strings: strings,
            language: widget.language,
            message: strings.t(Str.schoolsEmpty),
            onLogout: widget.auth.signOut,
          );
        }

        return SchoolPickerScreen(
          strings: strings,
          language: widget.language,
          auth: widget.auth,
          schools: _schools!,
          onSelect: selection.select,
        );
      },
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(child: CircularProgressIndicator()),
    );
  }
}

class _LoadingScreen extends StatelessWidget {
  const _LoadingScreen({required this.strings});

  final Strings strings;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 16),
            Text(strings.t(Str.schoolsLoading)),
          ],
        ),
      ),
    );
  }
}

class _MessageScreen extends StatelessWidget {
  const _MessageScreen({
    required this.strings,
    required this.language,
    required this.message,
    this.actionLabel,
    this.onAction,
    required this.onLogout,
  });

  final Strings strings;
  final LanguageController language;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final VoidCallback onLogout;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(strings.t(Str.appName)),
        actions: [
          LanguageToggleButton(language: language),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: strings.t(Str.homeLogout),
            onPressed: onLogout,
          ),
        ],
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(message, textAlign: TextAlign.center),
              if (actionLabel != null && onAction != null) ...[
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: onAction,
                  child: Text(actionLabel!),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}