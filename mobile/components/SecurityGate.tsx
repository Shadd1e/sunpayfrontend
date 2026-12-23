import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Colors, Fonts, Radius } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { security } from '../lib/api';

const CODES = ['security_setup_required', 'security_answer_required', 'security_answer_incorrect'];

type Ask = { setup: boolean; question: string; error: string };
type Question = { id: number; question: string };

/**
 * Wraps a payment request. If the server asks for the security answer, prompts
 * for it and sends the request again. Resolves to null if the user cancels.
 */
export function useSecurityGate() {
  const { colors } = useTheme();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [answer, setAnswer] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionId, setQuestionId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const resolver = useRef<((value: string | null) => void) | null>(null);

  async function run<T>(action: (securityAnswer?: string) => Promise<T>): Promise<T | null> {
    let securityAnswer: string | undefined;
    let question = '';
    for (;;) {
      try {
        return await action(securityAnswer);
      } catch (e: any) {
        if (!CODES.includes(e?.code)) throw e;
        const setup = e.code === 'security_setup_required';
        question = e.question ?? question;
        let loadError = '';
        if (setup) {
          try {
            const list = await security.getSecurityQuestions();
            setQuestions(list);
            setQuestionId(list[0]?.id ?? null);
          } catch {
            loadError = 'Could not load the questions. Close this and try again.';
          }
        }
        setAnswer('');
        setError(loadError);
        const next = await new Promise<string | null>(resolve => {
          resolver.current = resolve;
          setAsk({ setup, question, error: e.code === 'security_answer_incorrect' ? e.message : '' });
        });
        if (next === null) return null;
        securityAnswer = next;
      }
    }
  }

  function finish(value: string | null) {
    setAsk(null);
    resolver.current?.(value);
    resolver.current = null;
  }

  async function submit() {
    const value = answer.trim();
    if (!value || saving) return;
    if (!ask?.setup) return finish(value);
    if (questionId === null) return;
    setSaving(true);
    setError('');
    try {
      await security.setSecurityQuestion(questionId, value);
      finish(value);
    } catch (e: any) {
      setError(e?.message ?? 'Could not save your answer.');
    } finally {
      setSaving(false);
    }
  }

  const prompt = (
    <Modal visible={!!ask} transparent animationType="slide" onRequestClose={() => finish(null)}>
      <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[s.sheet, { backgroundColor: colors.card }]}>
          <Text style={[s.title, { color: colors.text }]}>{ask?.setup ? 'Set a security question' : 'Confirm it’s you'}</Text>
          <Text style={[s.body, { color: colors.text2 }]}>
            {ask?.setup ? 'This payment needs extra verification. Choose a question and answer to continue.' : ask?.question}
          </Text>
          {ask?.setup && questions.map(q => (
            <TouchableOpacity key={q.id} onPress={() => setQuestionId(q.id)} style={[s.option, { borderColor: questionId === q.id ? Colors.gold : colors.border }]}>
              <Text style={[s.body, { color: colors.text }]}>{q.question}</Text>
            </TouchableOpacity>
          ))}
          <TextInput
            value={answer}
            onChangeText={setAnswer}
            placeholder="Your answer"
            placeholderTextColor={colors.text3}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={submit}
            style={[s.input, { color: colors.text, borderColor: colors.border }]}
          />
          {error || ask?.error ? <Text style={[s.body, { color: Colors.red }]}>{error || ask?.error}</Text> : null}
          <TouchableOpacity style={s.primary} onPress={submit} disabled={saving || !answer.trim()}>
            {saving ? <ActivityIndicator color="#000" /> : <Text style={s.primaryText}>Continue</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.cancel} onPress={() => finish(null)} disabled={saving}>
            <Text style={[s.body, { color: colors.text2 }]}>Cancel payment</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );

  return { run, prompt };
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(8,11,17,0.62)' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 28, gap: 10 },
  title: { fontFamily: Fonts.lexend.extraBold, fontSize: 19 },
  body: { fontFamily: Fonts.lexend.regular, fontSize: 13, lineHeight: 19 },
  option: { borderWidth: 1, borderRadius: 13, padding: 12 },
  input: { borderWidth: 1, borderRadius: 14, padding: 14, fontFamily: Fonts.lexend.regular, fontSize: 14 },
  primary: { backgroundColor: Colors.gold, borderRadius: Radius.full, paddingVertical: 15, alignItems: 'center' },
  primaryText: { fontFamily: Fonts.lexend.extraBold, color: '#000', fontSize: 13 },
  cancel: { alignItems: 'center', paddingVertical: 8 },
});
