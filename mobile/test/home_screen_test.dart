import 'package:crm_ecoles_mobile/data/auth_service.dart';
import 'package:crm_ecoles_mobile/screens/home_screen.dart';
import 'package:crm_ecoles_mobile/state/auth_controller.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

Future<({bool switched, FakeAuthService service})> pumpHome(
  WidgetTester tester, {
  List<String> roles = const ['direction'],
  String? primaryColor,
}) async {
  var switched = false;
  final service = FakeAuthService(
    session: const AppSession(userId: 'u1', email: 'a@b.ma'),
  );
  final language = LanguageController();
  final auth = AuthController(service);
  addTearDown(language.dispose);
  addTearDown(auth.dispose);
  addTearDown(service.dispose);

  await tester.pumpWidget(
    MaterialApp(
      home: Directionality(
        textDirection: TextDirection.ltr,
        child: HomeScreen(
          school: buildSchool(
            name: 'Ecole Atlas',
            roles: roles,
            primaryColor: primaryColor,
          ),
          strings: language.strings,
          language: language,
          auth: auth,
          onSwitchSchool: () => switched = true,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();

  return (switched: switched, service: service);
}

void main() {
  testWidgets('shows the school name and role chips', (tester) async {
    await pumpHome(tester, roles: const ['direction', 'comptable']);

    expect(find.text('Ecole Atlas'), findsWidgets);
    expect(find.text('Direction'), findsOneWidget);
    expect(find.text('Comptable'), findsOneWidget);
  });

  testWidgets('shows mobile spaces according to roles', (tester) async {
    await pumpHome(tester, roles: const ['enseignant', 'parent']);

    expect(find.text('Espace enseignant'), findsOneWidget);
    expect(find.text('Mes enfants'), findsOneWidget);
    expect(find.text('Ma scolarité'), findsNothing);
    expect(find.text('Les espaces de gestion sont disponibles sur le web.'),
        findsNothing);
  });

  testWidgets('shows the web-only message without mobile roles', (tester) async {
    await pumpHome(tester, roles: const ['direction', 'secretariat']);

    expect(find.text('Les espaces de gestion sont disponibles sur le web.'),
        findsOneWidget);
    expect(find.text('Espace enseignant'), findsNothing);
    // Web-only staff keep their web inbox — no mobile notifications card.
    expect(find.text('Notifications'), findsNothing);
  });

  testWidgets('shows the notifications card for mobile roles', (tester) async {
    await pumpHome(tester, roles: const ['parent', 'eleve']);

    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Mes enfants'), findsOneWidget);
    expect(find.text('Ma scolarité'), findsOneWidget);
  });

  testWidgets('shows the messaging card for parents and teachers only', (
    tester,
  ) async {
    await pumpHome(tester, roles: const ['parent']);
    expect(find.text('Messagerie'), findsOneWidget);

    await pumpHome(tester, roles: const ['enseignant']);
    expect(find.text('Messagerie'), findsOneWidget);

    await pumpHome(tester, roles: const ['direction', 'secretariat']);
    expect(find.text('Messagerie'), findsNothing);
  });

  testWidgets('switch school and logout are wired', (tester) async {
    final service = FakeAuthService(
      session: const AppSession(userId: 'u1', email: 'a@b.ma'),
    );
    var switched = false;
    final language = LanguageController();
    final auth = AuthController(service);
    addTearDown(language.dispose);
    addTearDown(auth.dispose);
    addTearDown(service.dispose);

    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: HomeScreen(
            school: buildSchool(name: 'Ecole Atlas'),
            strings: language.strings,
            language: language,
            auth: auth,
            onSwitchSchool: () => switched = true,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text("Changer d'école"));
    await tester.pumpAndSettle();
    expect(switched, isTrue);

    await tester.tap(find.text('Se déconnecter').last);
    await tester.pumpAndSettle();
    expect(service.signOutCalls, 1);
  });
}