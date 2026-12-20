import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/result.dart';

const _api = '${ApiEndpoints.baseUrl}/api/learning';
typedef _Data = Map<String, dynamic>;
_Data _unwrap(Result<dynamic> r) {
  if (r.errorOrNull != null) throw FormatException(r.errorOrNull!);
  if (r.dataOrNull is! _Data) {
    throw const FormatException('رد غير متوقع من المنصة');
  }
  return r.dataOrNull as _Data;
}

Future<String?> _pick(ApiClient api, {bool formal = false}) async {
  final file = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    maxWidth: 1600,
    maxHeight: 1600,
    imageQuality: 78,
    requestFullMetadata: false,
  );
  if (file == null) return null;
  final bytes = await file.readAsBytes();
  final type = bytes.length < 12
      ? ''
      : bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF
      ? 'jpeg'
      : bytes[0] == 0x89 &&
          bytes[1] == 0x50 &&
          bytes[2] == 0x4E &&
          bytes[3] == 0x47
      ? 'png'
      : ascii.decode(bytes.sublist(0, 4), allowInvalid: true) == 'RIFF' &&
          ascii.decode(bytes.sublist(8, 12), allowInvalid: true) == 'WEBP'
      ? 'webp'
      : '';
  if (type.isEmpty || bytes.length > (formal ? 8000000 : 650000)) {
    throw const FormatException(
      'قصّ الصورة حول الإجابة واستخدم JPEG أو PNG أو WebP.',
    );
  }
  if (formal) {
    return _unwrap(
          await api.uploadEssayPhoto(
            '$_api/essay-exams/upload-answer-image',
            bytes,
            type,
          ),
        )['url']
        as String;
  }
  return _unwrap(
        await api.post(
          '$_api/essay-coach/photo',
          body: {'photo': 'data:image/$type;base64,${base64Encode(bytes)}'},
        ),
      )['text']
      as String;
}

class EssayExamsView extends StatefulWidget {
  const EssayExamsView({super.key});
  @override
  State<EssayExamsView> createState() => _EssayExamsViewState();
}

class _EssayExamsViewState extends State<EssayExamsView> {
  final answer = TextEditingController(), ask = TextEditingController();
  bool busy = false;
  String message = '', reply = '', language = 'ar', lesson = 'all';
  List exams = [], items = [], lessons = [];
  _Data stats = {};
  _Data? grade;
  int current = 0;
  ApiClient get api => context.read<ApiClient>();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) reload();
    });
  }

  @override
  void dispose() {
    answer.dispose();
    ask.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      message = '';
    });
    try {
      await task();
    } on FormatException catch (e) {
      message = e.message;
    } catch (_) {
      message = 'حصلت مشكلة. جرّب مرة تانية.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void reset() {
    answer.clear();
    ask.clear();
    grade = null;
    reply = '';
  }

  Future<void> session() async {
    final s = _unwrap(
      await api.get(
        '$_api/essay-coach/session?limit=6&lesson=${Uri.encodeQueryComponent(lesson)}',
      ),
    );
    if (!mounted) return;
    if (lessons.isEmpty && s['track'] == 'en') language = 'both';
    lessons = {
      for (final unit in s['curriculum'])
        for (final l in unit['lessons']) l['lesson'],
    }.toList();
    items = s['items'];
    current = 0;
    reset();
  }

  Future<void> reload() => run(() async {
    final client = api;
    final data = await Future.wait([
      client.get('$_api/essay-exams'),
      client.get('$_api/essay-coach/stats'),
    ]);
    if (!mounted) return;
    exams = data[0].dataOrNull?['exams'] ?? [];
    stats = data[1].dataOrNull ?? {};
    message = [
      for (final r in data)
        if (r.errorOrNull != null) r.errorOrNull,
    ].join('\n');
    items = [];
    await session();
  });
  Future<void> tutor(String question) => run(() async {
    reply = '';
    final result = _unwrap(
      await api.post(
        '$_api/essay-coach/ask',
        body: {
          'essayQuestionId': items[current]['id'],
          'language': language,
          'ask': question,
        },
      ),
    );
    reply = '${result["text"]}\nالمصدر • ${result["source"]}';
  });
  Future<void> submit() => run(() async {
    final client = api;
    grade = _unwrap(
      await client.post(
        '$_api/essay-coach/grade',
        body: {
          'essayQuestionId': items[current]['id'],
          'studentAnswer': answer.text,
          'practiceMode': 'write',
        },
      ),
    );
    stats = (await client.get('$_api/essay-coach/stats')).dataOrNull ?? stats;
  });
  Future<void> start(_Data exam) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(exam['title']),
        content: Text(
          'المدة ${exam["durationMinutes"]} دقيقة. هيتم التسليم عند انتهاء الوقت. المدرّس الذكي غير متاح أثناء الامتحان.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('رجوع'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('دخول الامتحان'),
          ),
        ],
      ),
    );
    if (!mounted || ok != true) return;
    bool opened = false;
    await run(() async {
      final client = api;
      final path = '$_api/essay-exams/${exam["id"]}';
      final detail = _unwrap(await client.get(path));
      if (detail['isSubmitted'] == true) {
        throw const FormatException('تم تسليم الامتحان بالفعل.');
      }
      final attempt = _unwrap(await client.post('$path/start', body: {}));
      if (!mounted) return;
      if (attempt['submission']?['status'] != 'in_progress') {
        throw const FormatException('تم التسليم مسبقًا. حدّث القائمة.');
      }
      final prefs = await SharedPreferences.getInstance();
      final key =
          'essay_${client.storage.getStudent()?["id"]}_${attempt["submissionId"]}';
      if (!mounted) return;
      opened = true;
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => _Paper(
            prefs: prefs,
            draftKey: key,
            exam: detail,
            start: DateTime.parse(attempt['startedAt']),
          ),
        ),
      );
    });
    if (mounted && opened) await reload();
  }

  Widget study() {
    if (items.isEmpty) {
      return const Text(
        'مفيش أسئلة متاحة حاليًا. اختار درس تاني أو حدّث الصفحة.',
      );
    }
    final q = items[current];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('${q["unit"]} • ${q["lesson"]}  (${current + 1}/${items.length})'),
        const SizedBox(height: 10),
        SelectableText(
          q['prompt'],
          style: Theme.of(context).textTheme.titleMedium,
        ),
        if (q['imageUrl'] != null && q['imageUrl'] != '') _image(q['imageUrl']),
        const SizedBox(height: 12),
        const Text(
          'الشرح من بنك المقالي. عند استخدام الخدمة قد تُرسل الرسالة أو الإجابة أو الصورة إلى Gemini. احذف بياناتك الشخصية أولًا.',
        ),
        DropdownButton<String>(
          value: language,
          items: const [
            DropdownMenuItem(value: 'ar', child: Text('بالمصري')),
            DropdownMenuItem(value: 'simple', child: Text('شرح مبسّط')),
            DropdownMenuItem(value: 'en', child: Text('English')),
            DropdownMenuItem(
              value: 'both',
              child: Text('English • شرح بالعربي'),
            ),
          ],
          onChanged: (v) => setState(() => language = v!),
        ),
        Wrap(
          spacing: 6,
          children: [
            for (final prompt in [
              'اشرح الفكرة',
              'اديني تلميح',
              'سمّعني بسؤال مشابه',
            ])
              ActionChip(label: Text(prompt), onPressed: () => tutor(prompt)),
          ],
        ),
        TextField(
          controller: ask,
          maxLength: 800,
          decoration: InputDecoration(
            labelText: 'اسأل عن الفكرة',
            suffixIcon: IconButton(
              icon: const Icon(Icons.send),
              onPressed: () {
                if (ask.text.trim().isNotEmpty) tutor(ask.text);
              },
            ),
          ),
        ),
        if (reply.isNotEmpty) SelectableText(reply),
        const Divider(height: 30),
        TextField(
          controller: answer,
          minLines: 4,
          maxLines: 10,
          maxLength: 6000,
          onChanged: (_) {
            if (grade != null) setState(() => grade = null);
          },
          decoration: const InputDecoration(
            labelText: 'اكتب إجابتك أو راجع النص المستخرج',
            border: OutlineInputBorder(),
          ),
        ),
        OutlinedButton.icon(
          onPressed: () => run(() async {
            final text = await _pick(api);
            if (text == null || !mounted) return;
            answer.text = [
              answer.text,
              text,
            ].where((x) => x.isNotEmpty).join('\n');
            grade = null;
            message = 'راجع النص خصوصًا الكلمات المعلّمة بـ [?] ثم اضغط تصحيح.';
          }),
          icon: const Icon(Icons.document_scanner_outlined),
          label: const Text('قراءة صورة بخط إيدك عبر Gemini'),
        ),
        FilledButton(
          onPressed: submit,
          child: const Text('صحّح إجابتي للتدريب'),
        ),
        if (grade != null)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: SelectableText(
                [
                  grade!['engine'] == 'self_compare'
                      ? 'مقارنة ذاتية'
                      : grade!['engine'] == 'gemini'
                      ? 'تقييم Gemini'
                      : 'تقييم محلي تقريبي',
                  if (grade!['engine'] != 'self_compare')
                    '${grade!["score"]} من ${grade!["maxPoints"]}',
                  grade!['feedback'],
                  for (final p in grade!['matchedPoints']) '✓ $p',
                  for (final p in grade!['missingPoints']) 'راجع • $p',
                  if (grade!['modelAnswer'] != null)
                    'النموذج: ${grade!["modelAnswer"]}',
                ].join('\n'),
              ),
            ),
          ),
        TextButton(
          onPressed: () {
            if (current + 1 < items.length) {
              setState(() {
                current++;
                reset();
                message = '';
              });
            } else {
              run(session);
            }
          },
          child: Text(
            current + 1 < items.length ? 'السؤال التالي' : 'تدريب جديد',
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => Directionality(
    textDirection: TextDirection.rtl,
    child: DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('إيدو • المدرّس الذكي'),
          actions: [
            IconButton(
              onPressed: busy ? null : reload,
              icon: const Icon(Icons.refresh),
            ),
          ],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'تدريب'),
              Tab(text: 'مستواك'),
              Tab(text: 'امتحانات'),
            ],
          ),
        ),
        body: Column(
          children: [
            if (busy) const LinearProgressIndicator(),
            if (message.isNotEmpty)
              Padding(padding: const EdgeInsets.all(10), child: Text(message)),
            Expanded(
              child: AbsorbPointer(
                absorbing: busy,
                child: TabBarView(
                  children: [
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        DropdownButton<String>(
                          isExpanded: true,
                          value: lesson,
                          items: [
                            const DropdownMenuItem(
                              value: 'all',
                              child: Text('كل الدروس'),
                            ),
                            for (final l in lessons)
                              DropdownMenuItem<String>(
                                value: l,
                                child: Text(l, overflow: TextOverflow.ellipsis),
                              ),
                          ],
                          onChanged: (v) => run(() async {
                            final old = lesson;
                            lesson = v!;
                            try {
                              await session();
                            } catch (_) {
                              lesson = old;
                              rethrow;
                            }
                          }),
                        ),
                        study(),
                      ],
                    ),
                    ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        Text(
                          'متوسط التدريب ${stats["avgScorePct"] ?? "—"}٪',
                          style: Theme.of(context).textTheme.headlineSmall,
                        ),
                        Text(
                          'محاولات ${stats["totalAttempts"] ?? 0} • أسئلة أتقنتها ${stats["masteredCount"] ?? 0} • للمراجعة ${stats["dueReviewCount"] ?? 0}',
                        ),
                        const Divider(),
                        const Text('الدروس من الأقل للأعلى في متوسط الدرجة'),
                        for (final l in stats['lessonSummary'] ?? [])
                          ListTile(
                            title: Text(l['lesson']),
                            subtitle: Text(
                              '${l["unit"]} • ${l["attempts"]} محاولة',
                            ),
                            trailing: Text('${l["avgPct"]}٪'),
                          ),
                      ],
                    ),
                    ListView(
                      padding: const EdgeInsets.all(12),
                      children: [
                        if (exams.isEmpty)
                          const Text('مفيش امتحانات متاحة للعرض.'),
                        for (final e in exams)
                          Card(
                            child: ListTile(
                              title: Text(e['title']),
                              subtitle: Text(
                                e['isSubmitted'] == true
                                    ? e['submission']['status'] == 'reviewed'
                                          ? 'الدرجة ${e["submission"]["adminScore"]} من ${e["totalPoints"]}\n${e["submission"]["adminFeedback"] ?? ""}'
                                          : 'تم التسليم • في انتظار المدرّس'
                                    : e['isLocked'] == true
                                    ? e['lockedReason']
                                    : '${e["questionsCount"]} سؤال • ${e["durationMinutes"]} دقيقة • دخول الامتحان',
                              ),
                              onTap:
                                  e['isSubmitted'] == true ||
                                      e['isLocked'] == true
                                  ? null
                                  : () => start(e),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

Widget _image(String url) => Image.network(
  Uri.parse(ApiEndpoints.baseUrl).resolve(url).toString(),
  errorBuilder: (_, _, _) => const Text('تعذّر عرض الصورة'),
);

class _Paper extends StatefulWidget {
  final SharedPreferences prefs;
  final String draftKey;
  const _Paper({
    required this.prefs,
    required this.draftKey,
    required this.exam,
    required this.start,
  });
  final _Data exam;
  final DateTime start;
  @override
  State<_Paper> createState() => _PaperState();
}

class _PaperState extends State<_Paper> {
  final answers = <String, String>{}, photos = <String, String>{};
  late Timer clock;
  Timer? debounce;
  bool confirming = false;
  Future<bool> persist() => widget.prefs.setString(
    widget.draftKey,
    jsonEncode({'answers': answers, 'photos': photos}),
  );
  bool busy = false, expired = false, attempted = false, done = false;
  String error = '';
  int get remaining => widget.start
      .add(Duration(minutes: widget.exam['durationMinutes']))
      .difference(DateTime.now())
      .inSeconds;
  @override
  void initState() {
    super.initState();
    final draft = widget.prefs.getString(widget.draftKey);
    if (draft != null) {
      try {
        final value = jsonDecode(draft);
        answers.addAll(Map<String, String>.from(value['answers']));
        photos.addAll(Map<String, String>.from(value['photos']));
      } catch (_) {
        error = 'تعذّر فتح المسودة.';
      }
    }
    expired = remaining <= 0;
    clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() => expired = remaining <= 0);
      if (expired && !busy && !attempted) {
        if (confirming) {
          Navigator.pop(context, false);
          confirming = false;
        }
        attempted = true;
        send();
      }
    });
  }

  @override
  void dispose() {
    clock.cancel();
    debounce?.cancel();
    if (!done) unawaited(persist());
    super.dispose();
  }

  Future<void> send() async {
    if (busy || done) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final r = await context.read<ApiClient>().post(
        '$_api/essay-exams/${widget.exam["id"]}/submit',
        body: {
          'answers': [
            for (final q in widget.exam['questions'])
              {
                'questionId': q['id'],
                'writtenText': answers[q['id']] ?? '',
                if (photos.containsKey(q['id']))
                  'attachmentUrl': photos[q['id']],
              },
          ],
        },
      );
      _unwrap(r);
      if (!mounted) return;
      done = true;
      debounce?.cancel();
      unawaited(widget.prefs.remove(widget.draftKey));
      clock.cancel();
      Navigator.pop(context);
    } catch (e) {
      if (mounted) {
        setState(() {
          busy = false;
          error = e is FormatException
              ? e.message
              : 'تعذّر التسليم. أعد المحاولة.';
        });
      }
    }
  }

  Future<void> attach(String id) async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final url = await _pick(context.read<ApiClient>(), formal: true);
      if (url != null) {
        photos[id] = url;
        await persist();
      }
    } catch (e) {
      error = e is FormatException ? e.message : 'تعذر اختيار الصورة';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final left = remaining.clamp(0, 864000);
    return PopScope(
      canPop: done,
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          appBar: AppBar(
            automaticallyImplyLeading: false,
            leading: IconButton(
              tooltip: 'حفظ على الجهاز والخروج • الوقت يستمر',
              icon: const Icon(Icons.close),
              onPressed: busy
                  ? null
                  : () async {
                      final saved = await persist();
                      if (!mounted || busy) return;
                      if (saved) {
                        Navigator.of(this.context).pop();
                      } else {
                        setState(() => error = 'تعذّر حفظ المسودة على الجهاز.');
                      }
                    },
            ),
            title: Text(widget.exam['title']),
            actions: [
              Padding(
                padding: const EdgeInsets.all(14),
                child: Text(
                  '${left ~/ 60}:${(left % 60).toString().padLeft(2, "0")}',
                  textDirection: TextDirection.ltr,
                ),
              ),
            ],
          ),
          body: Column(
            children: [
              if (busy) const LinearProgressIndicator(),
              if (error.isNotEmpty) Text(error),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    for (final q in widget.exam['questions']) ...[
                      Text('${q["prompt"]} (${q["points"]})'),
                      if (q['imageUrl'] != null && q['imageUrl'] != '')
                        _image(q['imageUrl']),
                      TextFormField(
                        key: ValueKey(q['id']),
                        initialValue: answers[q['id']],
                        enabled: !expired && !busy,
                        minLines: 3,
                        maxLines: 10,
                        onChanged: (s) {
                          answers[q['id']] = s;
                          debounce?.cancel();
                          debounce = Timer(
                            const Duration(milliseconds: 350),
                            persist,
                          );
                        },
                        decoration: const InputDecoration(hintText: 'إجابتك'),
                      ),
                      if (widget.exam['allowImageUpload'] == true)
                        OutlinedButton(
                          onPressed: expired || busy
                              ? null
                              : () => attach(q['id']),
                          child: Text(
                            photos.containsKey(q['id'])
                                ? 'تم الإرفاق • تغيير الصورة'
                                : 'إرفاق صورة للمدرّس',
                          ),
                        ),
                      const Divider(height: 32),
                    ],
                  ],
                ),
              ),
              SafeArea(
                child: FilledButton(
                  onPressed: busy
                      ? null
                      : () async {
                          if (expired) {
                            await send();
                            return;
                          }
                          confirming = true;
                          final confirmed = await showDialog<bool>(
                            context: context,
                            builder: (c) => AlertDialog(
                              content: const Text(
                                'تسليم نهائي للمدرّس؟ مش هتقدر تعدّل الإجابات بعد التسليم.',
                              ),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(c, false),
                                  child: const Text('مراجعة'),
                                ),
                                FilledButton(
                                  onPressed: () => Navigator.pop(c, true),
                                  child: const Text('تسليم'),
                                ),
                              ],
                            ),
                          );
                          confirming = false;
                          if (mounted && confirmed == true) await send();
                        },
                  child: Text(
                    expired ? 'إعادة محاولة التسليم' : 'تسليم الامتحان',
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
