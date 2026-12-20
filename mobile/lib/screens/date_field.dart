import 'package:material_ui/material_ui.dart';

String _formatDate(DateTime date) {
  final year = date.year.toString().padLeft(4, '0');
  final month = date.month.toString().padLeft(2, '0');
  final day = date.day.toString().padLeft(2, '0');
  return '$year-$month-$day';
}

DateTime? _parseDate(String? value) {
  if (value == null) return null;
  final parsed = DateTime.tryParse(value);
  return parsed;
}

/// Read-only date field opening the platform date picker.
/// Stores `yyyy-MM-dd`; [onChanged] receives `null` when cleared.
class DateField extends StatelessWidget {
  const DateField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.optional = false,
  });

  final String label;
  final String? value;
  final ValueChanged<String?> onChanged;
  final bool optional;

  Future<void> _pick(BuildContext context) async {
    final now = DateTime.now();
    final initial = _parseDate(value) ?? now;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(now.year - 2),
      lastDate: DateTime(now.year + 2),
    );
    if (picked != null) {
      onChanged(_formatDate(picked));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.labelMedium),
        const SizedBox(height: 6),
        Row(
          children: [
            Expanded(
              child: InkWell(
                onTap: () => _pick(context),
                borderRadius: BorderRadius.circular(12),
                child: InputDecorator(
                  decoration: InputDecoration(
                    filled: true,
                    suffixIcon: const Icon(Icons.calendar_today_outlined),
                  ),
                  child: Text(
                    value ?? '',
                    style: value == null
                        ? Theme.of(context).textTheme.bodyMedium
                        : null,
                  ),
                ),
              ),
            ),
            if (optional && value != null)
              IconButton(
                icon: const Icon(Icons.clear),
                onPressed: () => onChanged(null),
              ),
          ],
        ),
      ],
    );
  }
}