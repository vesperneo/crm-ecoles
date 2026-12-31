import 'package:material_ui/material_ui.dart';

import '../data/school_repository.dart';
import '../l10n/strings.dart';
import '../state/auth_controller.dart';
import '../state/language_controller.dart';
import 'language_toggle_button.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.school,
    required this.strings,
    required this.language,
    required this.auth,
    required this.onSwitchSchool,
    this.onOpenChildren,
    this.onOpenSelf,
    this.onOpenTeacher,
    this.onOpenNotifications,
    this.onOpenMessages,
  });

  final SchoolSummary school;
  final Strings strings;
  final LanguageController language;
  final AuthController auth;
  final VoidCallback onSwitchSchool;
  final VoidCallback? onOpenChildren;
  final VoidCallback? onOpenSelf;
  final VoidCallback? onOpenTeacher;
  final VoidCallback? onOpenNotifications;
  final VoidCallback? onOpenMessages;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final roles = school.roles;

    final spaces = <Widget>[];
    // Notifications (lot 14): mobile-channel roles only — web-only staff
    // (direction, secrétariat, comptable) keep their web inbox.
    if (roles.contains('parent') ||
        roles.contains('eleve') ||
        roles.contains('enseignant')) {
      spaces.add(_SpaceCard(
        icon: Icons.notifications_outlined,
        label: strings.t(Str.notificationsTitle),
        onTap: onOpenNotifications,
      ));
    }
    // Messagerie (lot 22): parents and teachers talk with the school and each
    // other about a student (RLS: participant threads only).
    if (roles.contains('parent') || roles.contains('enseignant')) {
      spaces.add(_SpaceCard(
        icon: Icons.forum_outlined,
        label: strings.t(Str.messagesTitle),
        onTap: onOpenMessages,
      ));
    }
    if (roles.contains('enseignant')) {
      spaces.add(_SpaceCard(
        icon: Icons.school_outlined,
        label: strings.t(Str.spaceTeacher),
        onTap: onOpenTeacher,
      ));
    }
    if (roles.contains('parent')) {
      spaces.add(_SpaceCard(
        icon: Icons.family_restroom_outlined,
        label: strings.t(Str.spaceChildren),
        onTap: onOpenChildren,
      ));
    }
    if (roles.contains('eleve')) {
      spaces.add(_SpaceCard(
        icon: Icons.menu_book_outlined,
        label: strings.t(Str.spaceSelf),
        onTap: onOpenSelf,
      ));
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(school.name),
        actions: [
          LanguageToggleButton(language: language),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: strings.t(Str.homeLogout),
            onPressed: auth.signOut,
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              _SchoolHeader(school: school, strings: strings),
              const SizedBox(height: 24),
              Text(
                strings.t(Str.homeRolesTitle),
                style: theme.textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final role in roles)
                    Chip(
                      label: Text(strings.roleLabel(role)),
                      side: BorderSide(
                        color: theme.colorScheme.outlineVariant,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 24),
              Text(
                strings.t(Str.homeSpacesTitle),
                style: theme.textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              if (spaces.isEmpty)
                Text(
                  strings.t(Str.spaceWebOnly),
                  style: theme.textTheme.bodyMedium,
                )
              else
                ...spaces,
              const SizedBox(height: 32),
              OutlinedButton.icon(
                icon: const Icon(Icons.swap_horiz),
                label: Text(strings.t(Str.homeSwitchSchool)),
                onPressed: onSwitchSchool,
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: auth.signOut,
                child: Text(strings.t(Str.homeLogout)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SchoolHeader extends StatelessWidget {
  const _SchoolHeader({required this.school, required this.strings});

  final SchoolSummary school;
  final Strings strings;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final logoUrl = school.logoUrl;

    return Row(
      children: [
        if (logoUrl != null && logoUrl.isNotEmpty)
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Image.network(
              logoUrl,
              width: 48,
              height: 48,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => _LogoFallback(theme: theme),
            ),
          )
        else
          _LogoFallback(theme: theme),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                strings.t(Str.appName),
                style: theme.textTheme.labelMedium?.copyWith(
                  color: theme.colorScheme.primary,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 1.2,
                ),
              ),
              Text(
                school.name,
                style: theme.textTheme.titleLarge,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _LogoFallback extends StatelessWidget {
  const _LogoFallback({required this.theme});

  final ThemeData theme;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: theme.colorScheme.primaryContainer,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Icon(Icons.school, color: theme.colorScheme.onPrimaryContainer),
    );
  }
}

class _SpaceCard extends StatelessWidget {
  const _SpaceCard({required this.icon, required this.label, this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: Icon(icon),
        title: Text(label),
        trailing: onTap == null
            ? null
            : const Icon(Icons.chevron_right),
        onTap: onTap,
      ),
    );
  }
}