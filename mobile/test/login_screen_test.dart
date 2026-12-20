import 'package:crm_ecoles_mobile/l10n/strings.dart';
import 'package:crm_ecoles_mobile/screens/login_screen.dart';
import 'package:crm_ecoles_mobile/state/auth_controller.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'fakes.dart';

Future<({AuthController auth, LanguageController language})> pumpLogin(
  WidgetTester tester, {
  FakeAuthService? service,
}) async {
  final fake = service ?? FakeAuthService();
  final language = LanguageController();
  final auth = AuthController(fake);
  addTearDown(language.dispose);
  addTearDown(auth.dispose);
  addTearDown(fake.dispose);

  // Mirrors the app root: the screen rebuilds from the language provider.
  await tester.pumpWidget(
    ChangeNotifierProvider.value(
      value: language,
      child: MaterialApp(
        home: Consumer<LanguageController>(
          builder: (context, lang, _) => Directionality(
            textDirection:
                lang.strings.isRtl ? TextDirection.rtl : TextDirection.ltr,
            child: LoginScreen(
              auth: auth,
              language: lang,
              strings: lang.strings,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();

  return (auth: auth, language: language);
}

void main() {
  testWidgets('shows the login form', (tester) async {
    await pumpLogin(tester);

    expect(find.text('Connexion'), findsOneWidget);
    expect(find.text('Adresse e-mail'), findsOneWidget);
    expect(find.text('Mot de passe'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
  });

  testWidgets('validates empty fields before signing in', (tester) async {
    final service = FakeAuthService();
    await pumpLogin(tester, service: service);

    await tester.tap(find.text('Se connecter'));
    await tester.pump();

    expect(find.text('Ce champ est obligatoire.'), findsNWidgets(2));
    expect(service.signInEmail, isNull);
  });

  testWidgets('validates the email format', (tester) async {
    await pumpLogin(tester);

    await tester.enterText(
      find.byType(TextFormField).first,
      'pas-un-email',
    );
    await tester.enterText(find.byType(TextFormField).last, 'secret');
    await tester.tap(find.text('Se connecter'));
    await tester.pump();

    expect(find.text('Adresse e-mail invalide.'), findsOneWidget);
  });

  testWidgets('signs in with the trimmed email', (tester) async {
    final service = FakeAuthService();
    await pumpLogin(tester, service: service);

    await tester.enterText(
      find.byType(TextFormField).first,
      '  parent@ecole.ma  ',
    );
    await tester.enterText(find.byType(TextFormField).last, 'secret');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(service.signInEmail, 'parent@ecole.ma');
    expect(service.signInPassword, 'secret');
    expect(find.text('Se connecter'), findsOneWidget);
  });

  testWidgets('shows the invalid message on AuthException', (tester) async {
    final service = FakeAuthService()
      ..signInError = AuthException('invalid', code: 'invalid_credentials');
    await pumpLogin(tester, service: service);

    await tester.enterText(
      find.byType(TextFormField).first,
      'parent@ecole.ma',
    );
    await tester.enterText(find.byType(TextFormField).last, 'wrong');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(find.text('E-mail ou mot de passe incorrect.'), findsOneWidget);
  });

  testWidgets('shows the generic message on unexpected errors', (tester) async {
    final service = FakeAuthService()..signInError = Exception('boom');
    await pumpLogin(tester, service: service);

    await tester.enterText(
      find.byType(TextFormField).first,
      'parent@ecole.ma',
    );
    await tester.enterText(find.byType(TextFormField).last, 'secret');
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    expect(
      find.text('Une erreur est survenue. Veuillez réessayer.'),
      findsOneWidget,
    );
  });

  testWidgets('toggles to arabic (rtl strings)', (tester) async {
    final context = await pumpLogin(tester);

    await tester.tap(find.byIcon(Icons.translate));
    await tester.pumpAndSettle();

    expect(context.language.language, AppLanguage.ar);
    expect(find.text('تسجيل الدخول'), findsOneWidget);
    expect(find.text('كلمة المرور'), findsOneWidget);
  });
}