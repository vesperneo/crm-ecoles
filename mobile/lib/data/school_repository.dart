import 'package:supabase_flutter/supabase_flutter.dart';

class SchoolSummary {
  SchoolSummary({
    required this.id,
    required this.name,
    required this.roles,
    this.primaryColor,
    this.logoUrl,
  });

  final String id;
  final String name;
  final List<String> roles;
  final String? primaryColor;
  final String? logoUrl;
}

/// Schools the signed-in user belongs to, with their roles — same query as
/// the web `listMySchools`, protected by RLS (own memberships only).
abstract class SchoolRepository {
  Future<List<SchoolSummary>> listMySchools(String userId);
}

class SupabaseSchoolRepository implements SchoolRepository {
  SupabaseSchoolRepository(this._client);

  final SupabaseClient _client;

  @override
  Future<List<SchoolSummary>> listMySchools(String userId) async {
    // postgrest-dart resolves to the list directly and throws
    // PostgrestException on error (RLS filters rows, never leaks them).
    final rows = await _client
        .from('memberships')
        .select('school_id, role, schools(id, name, primary_color, logo_url)')
        .eq('user_id', userId);

    final bySchool = <String, SchoolSummary>{};
    for (final row in rows) {
      final schoolId = row['school_id'] as String?;
      final role = row['role'] as String?;
      final school = _first(row['schools']);
      if (schoolId == null || role == null || school == null) continue;

      final id = school['id'] as String?;
      final name = school['name'] as String?;
      if (id == null || name == null) continue;

      final existing = bySchool[id];
      if (existing == null) {
        bySchool[id] = SchoolSummary(
          id: id,
          name: name,
          roles: [role],
          primaryColor: school['primary_color'] as String?,
          logoUrl: school['logo_url'] as String?,
        );
      } else if (!existing.roles.contains(role)) {
        existing.roles.add(role);
      }
    }

    final schools = bySchool.values.toList()
      ..sort((a, b) => a.name.compareTo(b.name));
    return schools;
  }

  static Map<String, dynamic>? _first(Object? value) {
    if (value is Map<String, dynamic>) return value;
    if (value is List) {
      if (value.isEmpty) return null;
      final first = value.first;
      return first is Map<String, dynamic> ? first : null;
    }
    return null;
  }
}