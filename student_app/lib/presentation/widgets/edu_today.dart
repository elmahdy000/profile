import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/constants/api_endpoints.dart';
import '../../core/network/api_client.dart';
import '../views/essay/essay_exams_view.dart';
import '../views/mistakes/my_mistakes_view.dart';

const _base = '${ApiEndpoints.baseUrl}/api/learning/edu';
typedef _Json = Map<String, dynamic>;

class EduToday extends StatefulWidget {
  const EduToday({required this.name, super.key});
  final String name;
  @override
  State<EduToday> createState() => _EduTodayState();
}

class _EduTodayState extends State<EduToday> {
  _Json? status, card;
  String error = '';
  bool show = false, loading = false, en = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) refresh();
    });
  }

  Future<void> refresh() async {
    if (loading) return;
    setState(() {
      loading = true;
      error = '';
    });
    final client = context.read<ApiClient>();
    final data = await Future.wait([
      client.get('$_base/status'),
      client.get('$_base/recall'),
    ]);
    if (!mounted) return;
    setState(() {
      status = data[0].dataOrNull;
      final recall = data[1].dataOrNull;
      card = recall?['card'];
      en = (recall?['track'] ?? status?['track']) == 'en';
      error = data[1].errorOrNull ?? '';
      loading = false;
      show = false;
    });
  }

  Future<void> open(Widget page) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => page));
    if (mounted) await refresh();
  }

  Future<void> tools(bool quiz) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _EduSheet(quiz: quiz, en: en),
    );
    if (mounted) await refresh();
  }

  Widget action(String title, IconData icon, VoidCallback onTap) =>
      OutlinedButton.icon(
        style: OutlinedButton.styleFrom(
          foregroundColor: Colors.white,
          side: const BorderSide(color: Colors.white30),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        ),
        onPressed: onTap,
        icon: Icon(icon, size: 17),
        label: Text(
          title,
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
        ),
      );
  @override
  Widget build(BuildContext context) {
    final c = card;
    final mistakes = status?['unresolvedMistakes'] ?? 0;
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xff142657), Color(0xff193779), Color(0xff096269)],
        ),
      ),
      padding: const EdgeInsets.all(16),
      child: DefaultTextStyle(
        style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.55),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const CircleAvatar(
                  backgroundColor: Color(0xffacfae7),
                  child: Icon(
                    Icons.smart_toy_rounded,
                    color: Color(0xff152553),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'إيدو معاك يا ${widget.name}',
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      if (status != null)
                        Text(
                          '${en ? "لغات • English + عربي" : "المسار العربي"}  •  حلّيت ${status?["solvedToday"] ?? 0} النهارده',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xffaff6ea),
                          ),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'تحديث',
                  onPressed: loading ? null : refresh,
                  icon: const Icon(Icons.refresh, color: Colors.white),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (loading)
              const LinearProgressIndicator()
            else if (error.isNotEmpty)
              Text(error)
            else if (c != null)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white10,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '${c["focused"] == true ? "من درس محتاج مراجعة" : "بطاقة اليوم"} • ${c["lesson"]}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xffaff6ea),
                      ),
                    ),
                    const Text('تقدر تعرّف المصطلح من غير ما تبص؟'),
                    Text(
                      c['term'],
                      textDirection: en ? TextDirection.ltr : TextDirection.rtl,
                      style: const TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    if (show) ...[
                      Text(
                        c['meaning'],
                        textDirection: en
                            ? TextDirection.ltr
                            : TextDirection.rtl,
                      ),
                      if (c['translation'] != '' &&
                          c['translation'] != c['meaning'])
                        Text(c['translation']),
                    ],
                    TextButton(
                      onPressed: () => setState(() => show = !show),
                      child: Text(
                        show ? 'جرّب تفتكر تاني' : 'اكشف الإجابة',
                        style: const TextStyle(color: Color(0xffffe2a1)),
                      ),
                    ),
                  ],
                ),
              )
            else
              const Text('نبدأ بسؤال سريع من درسك؟'),
            const SizedBox(height: 8),
            if (error.isEmpty && !loading) ...[
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xffa5f4de),
                  foregroundColor: const Color(0xff113a46),
                ),
                onPressed: () =>
                    mistakes > 0 ? open(const MyMistakesView()) : tools(true),
                icon: Icon(mistakes > 0 ? Icons.replay : Icons.flash_on),
                label: Text(
                  mistakes > 0 ? 'راجع أخطاءك • $mistakes' : 'ابدأ بسؤال سريع',
                ),
              ),
              Wrap(
                spacing: 8,
                children: [
                  if (mistakes > 0)
                    action('سؤال سريع', Icons.flash_on, () => tools(true)),
                  action('اسأل وقارن', Icons.search, () => tools(false)),
                  action(
                    'سمّع وصحّح',
                    Icons.edit_note,
                    () => open(const EssayExamsView()),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _EduSheet extends StatefulWidget {
  const _EduSheet({required this.quiz, required this.en});
  final bool quiz, en;
  @override
  State<_EduSheet> createState() => _EduSheetState();
}

class _EduSheetState extends State<_EduSheet> {
  final query = TextEditingController();
  _Json? question, pinned;
  int? choice, correct;
  List results = [];
  bool busy = false, searched = false;
  String error = '';
  @override
  void initState() {
    super.initState();
    if (widget.quiz) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) request();
      });
    }
  }

  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  Future<void> request([int? index]) async {
    if (busy) return;
    final text = query.text.trim();
    if (!widget.quiz && text.length < 2) {
      setState(() => error = 'اكتب حرفين على الأقل');
      return;
    }
    setState(() {
      busy = true;
      error = '';
    });
    final client = context.read<ApiClient>();
    final exclude = question == null
        ? ''
        : '?excludeId=${question!["questionBankId"]}';
    final r = index != null
        ? await client.post(
            '$_base/quick-answer',
            body: {
              'questionBankId': question!['questionBankId'],
              'selectedOption': index,
            },
          )
        : await client.get(
            widget.quiz
                ? '$_base/quick-question$exclude'
                : '$_base/ask?q=${Uri.encodeQueryComponent(text)}&type=all',
          );
    if (!mounted) return;
    setState(() {
      busy = false;
      final data = r.dataOrNull;
      if (data == null) {
        error = r.errorOrNull ?? 'تعذر إكمال الطلب';
        return;
      }
      if (index != null) {
        choice = index;
        correct = data['correctIndex'];
      } else if (widget.quiz) {
        question = data;
        choice = null;
        correct = null;
      } else {
        results = data['results'] ?? [];
        searched = true;
      }
    });
  }

  Widget definition(dynamic d, {bool fixed = false}) => Card(
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            d['lesson'] ?? '',
            style: Theme.of(context).textTheme.labelSmall,
          ),
          Text(d['term'], style: Theme.of(context).textTheme.titleMedium),
          Text(d['meaning']),
          if ((d['translation'] ?? '') != '') Text(d['translation']),
          if ((d['explanation'] ?? '') != '') Text(d['explanation']),
          if (fixed || d['kind'] == 'definition')
            TextButton(
              onPressed: () => setState(() {
                pinned = fixed ? null : d;
                if (!fixed) {
                  query.clear();
                  results = [];
                  searched = false;
                }
              }),
              child: Text(
                fixed
                    ? 'إلغاء التثبيت'
                    : 'ثبّت المصطلح وابحث عن التاني للمقارنة',
              ),
            ),
        ],
      ),
    ),
  );
  @override
  Widget build(BuildContext context) {
    final q = question;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: FractionallySizedBox(
          heightFactor: 0.86,
          child: Column(
            children: [
              ListTile(
                title: Text(
                  widget.quiz ? 'إيدو • سؤال سريع' : 'إيدو • اسأل وقارن',
                ),
                trailing: IconButton(
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ),
              if (!widget.quiz)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: TextField(
                    controller: query,
                    enabled: !busy,
                    onSubmitted: (_) => request(),
                    decoration: InputDecoration(
                      hintText: pinned == null
                          ? 'مصطلح أو سؤال من المنهج'
                          : 'ابحث عن المصطلح التاني',
                      suffixIcon: IconButton(
                        onPressed: () => request(),
                        icon: const Icon(Icons.search),
                      ),
                    ),
                  ),
                ),
              if (busy) const LinearProgressIndicator(),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (error.isNotEmpty) ...[
                      Text(error),
                      if (q == null && widget.quiz)
                        TextButton(
                          onPressed: () => request(),
                          child: const Text('حاول تاني'),
                        ),
                    ],
                    if (q != null) ...[
                      Text(
                        '${q["fromWeakLesson"] == true ? "مراجعة نقطة ضعف • " : ""}${q["lesson"]}',
                      ),
                      const SizedBox(height: 12),
                      Text(
                        q['prompt'],
                        textDirection: widget.en
                            ? TextDirection.ltr
                            : TextDirection.rtl,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      for (int i = 0; i < q['options'].length; i++)
                        Card(
                          child: ListTile(
                            onTap: busy || choice != null
                                ? null
                                : () => request(i),
                            title: Text(
                              q['options'][i],
                              textDirection: widget.en
                                  ? TextDirection.ltr
                                  : TextDirection.rtl,
                            ),
                            trailing: i == correct
                                ? const Icon(
                                    Icons.check_circle,
                                    color: Colors.green,
                                  )
                                : i == choice
                                ? const Icon(Icons.cancel, color: Colors.red)
                                : null,
                          ),
                        ),
                      if (choice != null) ...[
                        Text(
                          choice == correct
                              ? 'إجابة صحيحة، أحسنت!'
                              : 'راجع الإجابة المحددة بالأخضر.',
                        ),
                        if (q['explanation'] != null) Text(q['explanation']),
                        FilledButton(
                          onPressed: busy ? null : () => request(),
                          child: const Text('سؤال تاني'),
                        ),
                      ],
                    ],
                    if (pinned != null) definition(pinned, fixed: true),
                    if (searched && results.isEmpty && error.isEmpty)
                      const Text('مفيش نتيجة في منهجك. جرّب كلمة أقصر.'),
                    for (final item in results) definition(item),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
