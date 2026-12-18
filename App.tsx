import React, { useEffect, useRef, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, View
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { CATALOG, DEFAULT_FOCUS_TOPIC_IDS, TOPICS } from './src/data/catalog';
import { calculateNet, formatNet, validateSubjectResult } from './src/lib/analytics';
import { aiConfigured, askRemoteCoach, askRemoteExamScan, askRemotePlan, getAiOwnerId } from './src/lib/ai';
import { answerLocalQuestion, buildLocalCoachReport } from './src/lib/localCoach';
import { buildDailyPlan, buildPlannerContext, createPlanFromAi, getCompletedMinutes, getTaskProgress, mergePlanPreservingCompleted, replanRemainingTasks } from './src/lib/planner';
import { createInitialState, getCorruptBackup, loadState, makeBackup, restoreBackup, saveRestoreCheckpoint, saveState } from './src/lib/storage';
import type { AppState, MockExam, MockSubjectResult, StudyTask, TopicStatus } from './src/lib/types';

const C = {
  bg: '#090E19', panel: '#121A2A', panel2: '#172238', border: '#27344B',
  text: '#F1F5FB', muted: '#93A2BA', faint: '#687892', blue: '#8BB8FF',
  blueDark: '#233C63', burgundy: '#6D2C46', green: '#70C6A0', amber: '#E5B66C', red: '#EB8D8D'
};

type Tab = 'home'|'plan'|'topics'|'exams'|'coach'|'settings';
const TAB_ITEMS: { id: Tab; label: string; icon: string }[] = [
  {id:'home',label:'Ana sayfa',icon:'⌂'}, {id:'plan',label:'Program',icon:'▤'},
  {id:'topics',label:'Konular',icon:'▦'}, {id:'exams',label:'Denemeler',icon:'◎'},
  {id:'coach',label:'AI koç',icon:'✦'}, {id:'settings',label:'Ayarlar',icon:'⚙'}
];

function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function niceDate() { return new Date().toLocaleDateString('tr-TR', { weekday:'long', day:'numeric', month:'long', year:'numeric' }); }
function id() { return `${Date.now()}-${Math.random().toString(36).slice(2,8)}`; }
function statusLabel(status: TopicStatus) {
  return ({not_started:'Başlanmadı',learning:'Öğreniliyor',practicing:'Soru çözülüyor',completed:'Tamamlandı',needs_revision:'Tekrar gerekli'} as const)[status];
}
function kindLabel(kind: StudyTask['kind']) { return kind === 'learn' ? 'KONU ÖĞRENİMİ' : kind === 'revision' ? 'TEKRAR' : 'SORU PRATİĞİ'; }
function hoursLabel(mins: number) { return `${Math.floor(mins/60)} sa ${mins%60 ? `${mins%60} dk` : ''}`.trim(); }

function AppButton({ title, onPress, secondary=false, compact=false, danger=false, disabled=false }: {title:string; onPress:()=>void; secondary?:boolean; compact?:boolean; danger?:boolean; disabled?:boolean}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed})=>[
    styles.button, secondary && styles.buttonSecondary, danger && styles.buttonDanger,
    compact && styles.buttonCompact, disabled && {opacity:0.42}, pressed && !disabled && {opacity:0.76}
  ]}><Text style={[styles.buttonText, secondary && styles.buttonTextSecondary, danger && {color:C.red}, compact && {fontSize:12}]}>{title}</Text></Pressable>;
}
function Card({ children, style }: {children:React.ReactNode; style?:any}) { return <View style={[styles.card,style]}>{children}</View>; }
function SectionTitle({ title, right }: {title:string; right?:React.ReactNode}) { return <View style={styles.sectionRow}><Text style={styles.sectionTitle}>{title}</Text>{right}</View>; }
function Chip({label,active,onPress}: {label:string;active:boolean;onPress:()=>void}) {
  return <Pressable onPress={onPress} style={[styles.chip,active && styles.chipActive]}><Text style={[styles.chipText,active && styles.chipTextActive]}>{label}</Text></Pressable>;
}
function Field({label,value,onChange,placeholder,keyboardType='default',suffix}: {label:string;value:string;onChange:(v:string)=>void;placeholder?:string;keyboardType?:any;suffix?:string}) {
  return <View style={{gap:6,flex:1}}><Text style={styles.fieldLabel}>{label}</Text><View style={styles.fieldWrap}><TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.faint} keyboardType={keyboardType} style={styles.fieldInput}/>{suffix ? <Text style={styles.fieldSuffix}>{suffix}</Text> : null}</View></View>;
}
function ProgressBar({value}: {value:number}) { return <View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${Math.max(0,Math.min(1,value))*100}%`}]} /></View>; }

function MainApp() {
  const [data,setData] = useState<AppState>(createInitialState());
  const [ready,setReady] = useState(false);
  const [loadError,setLoadError] = useState('');
  const [saveError,setSaveError] = useState('');
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const dataRef = useRef(data);
  dataRef.current = data;
  const [tab,setTab] = useState<Tab>('home');
  const [setupName,setSetupName] = useState('');
  const [setupTyt,setSetupTyt] = useState('');
  const [setupAyt,setSetupAyt] = useState('');
  const [selectedSubject,setSelectedSubject] = useState('tyt-matematik');
  const [topicSearch,setTopicSearch] = useState('');
  const [topicExamFilter,setTopicExamFilter] = useState<'ALL'|'TYT'|'AYT'>('ALL');
  const [chatInput,setChatInput] = useState('');
  const [sending,setSending] = useState(false);
  const [examModal,setExamModal] = useState(false);
  const [examType,setExamType] = useState<'TYT'|'AYT'>('TYT');
  const [examTitle,setExamTitle] = useState('');
  const [examInputs,setExamInputs] = useState<Record<string,{correct:string;wrong:string;blank:string}>>({});
  const [scanNote,setScanNote] = useState('');
  const [scanBusy,setScanBusy] = useState(false);
  const [planBusy,setPlanBusy] = useState(false);
  const [aiOwner,setAiOwner] = useState('');

  useEffect(() => {
    let alive = true;
    loadState().then((loaded) => {
      if (!alive) return;
      const key = dateKey();
      if (!loaded.plans[key]) loaded.plans[key] = buildDailyPlan(loaded);
      setData(loaded);
      setReady(true);
    }).catch((error) => {
      if (!alive) return;
      setLoadError(error instanceof Error ? error.message : 'Telefon hafızasındaki veriler okunamadı.');
      setReady(true);
    });
    return () => { alive = false; };
  },[]);

  useEffect(() => {
    if (!ready || loadError) return;
    // Serialize writes: a slower older save can never finish after and overwrite a newer state.
    const snapshot = data;
    saveQueue.current = saveQueue.current.catch(() => undefined).then(() => saveState(snapshot))
      .then(() => setSaveError(''))
      .catch(() => setSaveError('Veriler cihaza kaydedilemedi. Depolama alanını kontrol et.'));
  },[data,ready,loadError]);

  async function retryLoad() {
    setReady(false);
    setLoadError('');
    try {
      const loaded = await loadState();
      const key = dateKey();
      if (!loaded.plans[key]) loaded.plans[key] = buildDailyPlan(loaded);
      setData(loaded);
      setReady(true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Telefon hafızasındaki veriler okunamadı.');
      setReady(true);
    }
  }

  const todayTasks = data.plans[dateKey()] ?? [];
  const taskProgress = getTaskProgress(todayTasks);
  const completedMinutes = getCompletedMinutes(todayTasks);
  const completedTopics = Object.values(data.progress).filter(x=>x.status==='completed').length;
  const activeTopics = TOPICS.filter(t => isTopicActive(t.id,data)).length;
  const lastTytExam = [...data.exams].filter(x=>x.type==='TYT').sort((a,b)=>b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];

  function isTopicActive(topicId:string, source=data) {
    const isDefault = DEFAULT_FOCUS_TOPIC_IDS.has(topicId) && !source.disabledTopicIds.includes(topicId);
    const isManuallyEnabled = source.enabledTopicIds.includes(topicId);
    const isAytMath = topicId.startsWith('ayt-matematik-') || topicId.startsWith('ayt-geometri-');
    return (isDefault || isManuallyEnabled) && (!isAytMath || source.profile.includeAytMath);
  }

  function patchProfile(patch:Partial<AppState['profile']>) { setData(prev=>replanRemainingTasks({...prev,profile:{...prev.profile,...patch}})); }
  async function makePlan() {
    if (planBusy) return;
    setPlanBusy(true);
    setTab('plan');
    const planDate = new Date();
    const key = dateKey(planDate);
    const snapshot = dataRef.current;
    const existingCompleted = (snapshot.plans[key] ?? []).filter((task) => task.completed);
    const completedTopicIds = existingCompleted.map((task) => task.topicId);
    const remainingMinutes = Math.max(0, snapshot.profile.dailyMinutes - getCompletedMinutes(existingCompleted));
    if (remainingMinutes < 60) {
      setData((prev) => replanRemainingTasks(prev, planDate));
      setPlanBusy(false);
      Alert.alert('Kalan süre kısa', 'Tamamladığın görevler korundu. Kalan süre 60 dakikadan az olduğu için kısa yerel plan kullanıldı.');
      return;
    }
    const planningSnapshot: AppState = {
      ...snapshot,
      disabledTopicIds: [...new Set([...snapshot.disabledTopicIds, ...completedTopicIds])],
      profile: { ...snapshot.profile, dailyMinutes: remainingMinutes }
    };
    try {
      let tasks: StudyTask[] | null = null;
      if (aiConfigured) {
        const aiPlan = await askRemotePlan(buildPlannerContext(planningSnapshot));
        tasks = createPlanFromAi(aiPlan, planningSnapshot);
        if (!tasks) throw new Error('AI planı kurallara uygun değildi; güvenli yerel plan kullanıldı.');
      }
      if (!tasks) tasks = buildDailyPlan(planningSnapshot);
      setData((prev) => {
        const currentCompleted = (prev.plans[key] ?? []).filter((task) => task.completed);
        const completedChanged = currentCompleted.map((task) => task.id).join('|') !== existingCompleted.map((task) => task.id).join('|');
        if (completedChanged || prev.profile.dailyMinutes !== snapshot.profile.dailyMinutes) return replanRemainingTasks(prev, planDate);
        return mergePlanPreservingCompleted(prev, tasks!, planDate);
      });
      if (!aiConfigured) Alert.alert('Yerel program hazır', 'AI sunucusu bağlı olmadığı için program telefonunda oluşturuldu. AI planı için sunucu yapılandırması gerekir.');
    } catch (error) {
      setData((prev) => replanRemainingTasks(prev, planDate));
      Alert.alert('Güvenli yerel plan kullanıldı', `AI planı oluşturulamadı. Günlük program yerel kurallarla hazırlandı.\n\n${error instanceof Error ? error.message : 'Bilinmeyen bağlantı hatası.'}`);
    } finally { setPlanBusy(false); }
  }

  function toggleTask(taskId:string) {
    setData(prev=>{
      const list = prev.plans[dateKey()] ?? [];
      const updated = list.map(task=>task.id===taskId ? {...task,completed:!task.completed,completedMinutes:!task.completed ? task.plannedMinutes : undefined,completedAt:!task.completed ? new Date().toISOString() : undefined} : task);
      return replanRemainingTasks({...prev,plans:{...prev.plans,[dateKey()]:updated}});
    });
  }
  function cycleTopic(topicId:string) {
    const sequence:TopicStatus[]=['not_started','learning','practicing','completed','needs_revision'];
    setData(prev=>{
      const current=prev.progress[topicId];
      const next=sequence[(sequence.indexOf(current?.status ?? 'not_started')+1)%sequence.length];
      const updated={...prev,progress:{...prev.progress,[topicId]:{status:next,confidence:current?.confidence ?? 3,updatedAt:new Date().toISOString()}}};
      return replanRemainingTasks(updated);
    });
  }
  function changeConfidence(topicId:string,delta:number) {
    setData(prev=>{
      const current=prev.progress[topicId] ?? {status:'not_started' as TopicStatus,confidence:3,updatedAt:new Date().toISOString()};
      const updated={...prev,progress:{...prev.progress,[topicId]:{...current,confidence:Math.max(1,Math.min(5,current.confidence+delta)),updatedAt:new Date().toISOString()}}};
      return replanRemainingTasks(updated);
    });
  }
  function toggleTopicFocus(topicId:string) {
    setData(prev=>{
      const isDefault=DEFAULT_FOCUS_TOPIC_IDS.has(topicId);
      if (isDefault) {
        const disabled=prev.disabledTopicIds.includes(topicId) ? prev.disabledTopicIds.filter(x=>x!==topicId) : [...prev.disabledTopicIds,topicId];
        return replanRemainingTasks({...prev,disabledTopicIds:disabled});
      }
      const enabled=prev.enabledTopicIds.includes(topicId) ? prev.enabledTopicIds.filter(x=>x!==topicId) : [...prev.enabledTopicIds,topicId];
      return replanRemainingTasks({...prev,enabledTopicIds:enabled});
    });
  }
  function finishSetup() {
    const parsedTyt=Number(setupTyt.replace(',','.'));
    const parsedAyt=Number(setupAyt.replace(',','.'));
    setData(prev=>{
      const next={...prev,profile:{...prev.profile,displayName:setupName.trim() || 'Öğrenci',currentTytNet:setupTyt.trim() && Number.isFinite(parsedTyt) ? Math.max(0,Math.min(120,parsedTyt)) : null,currentAytNet:setupAyt.trim() && Number.isFinite(parsedAyt) ? Math.max(0,Math.min(80,parsedAyt)) : null},hasCompletedSetup:true};
      return {...next,plans:{...next.plans,[dateKey()]:buildDailyPlan(next)}};
    });
  }

  const examRows = examType==='TYT'
    ? [{name:'Türkçe',max:40},{name:'Matematik',max:40},{name:'Fen Bilimleri',max:20},{name:'Sosyal Bilimler',max:20}]
    : [{name:'Matematik',max:40},{name:'Fizik',max:14},{name:'Kimya',max:13},{name:'Biyoloji',max:13}];

  async function scanExamFile() {
    if (!aiConfigured) {
      Alert.alert('AI bağlantısı gerekli','Fotoğraf/PDF okuma, güvenli AI sunucusu kurulduktan sonra çalışır. Denemeyi şu anda elle kaydedebilirsin.');
      return;
    }
    if (scanBusy) return;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf','image/jpeg','image/png','image/webp'],
        copyToCacheDirectory: true,
        multiple: false
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const file = picked.assets[0];
      if (file.size && file.size > 7 * 1024 * 1024) {
        Alert.alert('Dosya çok büyük','Lütfen 7 MB veya daha küçük bir PDF ya da görsel seç.');
        return;
      }
      const mimeType = (file.mimeType || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '')).toLowerCase();
      if (!['application/pdf','image/jpeg','image/png','image/webp'].includes(mimeType)) {
        Alert.alert('Dosya biçimi desteklenmiyor','PDF, JPG, PNG veya WEBP dosyası seç.');
        return;
      }
      setScanBusy(true);
      const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
      if (!base64 || base64.length > 10_000_000) throw new Error('Dosya boyutu güvenli aktarım sınırını aşıyor.');
      const scan = await askRemoteExamScan({ fileName:file.name, mimeType, base64 });
      if (scan.examType === 'UNSURE') { Alert.alert('Sınav türü belirsiz','AI belgenin TYT mi AYT mi olduğunu kesin ayırt edemedi. Denemeyi elle giriş ekranından kaydet.'); return; }
      const chosenType: 'TYT'|'AYT' = scan.examType === 'AYT' ? 'AYT' : 'TYT';
      const rows = chosenType === 'TYT'
        ? [{name:'Türkçe',max:40},{name:'Matematik',max:40},{name:'Fen Bilimleri',max:20},{name:'Sosyal Bilimler',max:20}]
        : [{name:'Matematik',max:40},{name:'Fizik',max:14},{name:'Kimya',max:13},{name:'Biyoloji',max:13}];
      const normalized = (value:string) => {
        const v=value.toLocaleLowerCase('tr-TR');
        if (v.includes('türkçe')) return 'Türkçe';
        if (v.includes('matematik') || v.includes('geometri')) return 'Matematik';
        if (v.includes('fen') || v.includes('fizik') || v.includes('kimya') || v.includes('biyoloji')) return chosenType==='TYT'?'Fen Bilimleri':(v.includes('fizik')?'Fizik':v.includes('kimya')?'Kimya':v.includes('biyoloji')?'Biyoloji':'Fen Bilimleri');
        if (v.includes('sosyal') || v.includes('tarih') || v.includes('coğrafya') || v.includes('felsefe') || v.includes('din')) return 'Sosyal Bilimler';
        return value;
      };
      const mapped:Record<string,{correct:string;wrong:string;blank:string}>={};
      const uncertainties=[...scan.uncertainties];
      for (const row of rows) {
        const matched=scan.subjects.filter(s=>normalized(s.name)===row.name);
        const exact=matched.find(s=>s.name.toLocaleLowerCase('tr-TR')===row.name.toLocaleLowerCase('tr-TR'));
        const candidates=exact?[exact]:matched;
        if (candidates.length===1) {
          const item=candidates[0];
          mapped[row.name]={correct:item.correct===null?'':String(item.correct),wrong:item.wrong===null?'':String(item.wrong),blank:item.blank===null?'':String(item.blank)};
          if (item.confidence!=='high') uncertainties.push(`${row.name}: okuma güveni ${item.confidence}. Kaydetmeden önce kontrol et.`);
          if (item.note) uncertainties.push(`${row.name}: ${item.note}`);
        } else if (candidates.length>1) {
          const combined=candidates.every(x=>x.correct!==null&&x.wrong!==null&&x.blank!==null);
          if (combined) mapped[row.name]={correct:String(candidates.reduce((sum,x)=>sum+(x.correct??0),0)),wrong:String(candidates.reduce((sum,x)=>sum+(x.wrong??0),0)),blank:String(candidates.reduce((sum,x)=>sum+(x.blank??0),0))};
          else mapped[row.name]={correct:'',wrong:'',blank:''};
          uncertainties.push(`${row.name}: birden fazla satır eşleştirildi. Toplamın doğruluğunu kontrol et.`);
        }
      }
      if (!Object.keys(mapped).length) {
        Alert.alert('Sonuç çıkarılamadı',scan.uncertainties.join('\n') || 'Belgede tanınabilir ders neti bulunamadı. Manuel giriş kullanabilirsin.');
        return;
      }
      setExamType(chosenType);
      setExamTitle(scan.title || `${chosenType} taranmış deneme`);
      setExamInputs(mapped);
      setScanNote(uncertainties.length ? `AI okuma notları:\n• ${uncertainties.join('\n• ')}` : 'AI okuması tamamlandı. Tüm doğru, yanlış ve boş sayılarını kaydetmeden önce kontrol et.');
      setExamModal(true);
    } catch (error) {
      Alert.alert('Dosya analiz edilemedi',error instanceof Error?error.message:'Beklenmeyen bir dosya veya bağlantı hatası oluştu.');
    } finally { setScanBusy(false); }
  }

  function saveExam() {
    const results:MockSubjectResult[]=[];
    for (const row of examRows) {
      const raw=examInputs[row.name] ?? {correct:'',wrong:'',blank:''};
      if (scanNote && (raw.correct.trim()==='' || raw.wrong.trim()==='')) {
        Alert.alert('Okuma eksik',`${row.name} için doğru ve yanlış sayılarını kontrol edip gir. AI'nın okuyamadığı alanlar sıfır kabul edilmez.`);
        return;
      }
      const parseCount=(value:string, label:string):number|null=>{
        if (value.trim()==='') return null;
        const parsed=Number(value.replace(',','.'));
        if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
          Alert.alert(`${row.name} verisi hatalı`,`${label} tam sayı olmalıdır.`);
          return Number.NaN;
        }
        return parsed;
      };
      const parsedCorrect=parseCount(raw.correct,'Doğru');
      const parsedWrong=parseCount(raw.wrong,'Yanlış');
      const parsedBlank=parseCount(raw.blank,'Boş');
      if ([parsedCorrect,parsedWrong,parsedBlank].some(x=>Number.isNaN(x))) return;
      const correct=parsedCorrect ?? 0;
      const wrong=parsedWrong ?? 0;
      const blank=parsedBlank ?? Math.max(0,row.max-correct-wrong);
      const error=validateSubjectResult({correct,wrong,blank},row.max);
      if (error) { Alert.alert(`${row.name} verisi hatalı`,error); return; }
      results.push({name:row.name,correct,wrong,blank,net:calculateNet(correct,wrong)});
    }
    const totalNet=results.reduce((sum,x)=>sum+x.net,0);
    const exam:MockExam={id:id(),date:dateKey(),title:examTitle.trim() || `${examType} Denemesi`,type:examType,results,totalNet,createdAt:new Date().toISOString()};
    setData(prev=>replanRemainingTasks({...prev,exams:[exam,...prev.exams]}));
    setExamModal(false); setExamInputs({}); setExamTitle(''); setScanNote('');
    Alert.alert('Deneme kaydedildi',`${exam.type} toplam neti: ${formatNet(totalNet)}\nBoş sayılarını girmezsen doğru ve yanlışlardan hesaplanır.`);
  }

  async function sendChat() {
    const message=chatInput.trim();
    if (!message || sending) return;
    setChatInput(''); setSending(true);
    const userMessage={id:id(),role:'user' as const,text:message,createdAt:new Date().toISOString(),source:'local' as const};
    setData(prev=>({...prev,chat:[...prev.chat,userMessage].slice(-80)}));
    const context={profile:data.profile,progressSummary:{completed:completedTopics,active:activeTopics,needsRevision:Object.values(data.progress).filter(x=>x.status==='needs_revision').length},recentExams:data.exams.slice(0,5).map(x=>({date:x.date,type:x.type,totalNet:x.totalNet,results:x.results}))};
    try {
      const reply=aiConfigured ? await askRemoteCoach(message,context) : answerLocalQuestion(message,data);
      setData(prev=>({...prev,chat:[...prev.chat,{id:id(),role:'assistant',text:reply,createdAt:new Date().toISOString(),source:aiConfigured?'ai':'local'}].slice(-80)}));
    } catch (error) {
      const reason=error instanceof Error ? error.message : 'Bilinmeyen bağlantı hatası.';
      setData(prev=>({...prev,chat:[...prev.chat,{id:id(),role:'assistant',text:`AI bağlantısı başarısız: ${reason}\n\nŞimdilik çevrimdışı koç önerisi: ${answerLocalQuestion(message,prev)}`,createdAt:new Date().toISOString(),source:'local'}].slice(-80)}));
    } finally { setSending(false); }
  }

  async function copyBackup() {
    try { await Clipboard.setStringAsync(await makeBackup(data)); Alert.alert('Yedek hazır','Tam yedek metni panoya kopyalandı. Bunu güvenli bir notta veya kendi dosyanda sakla.'); }
    catch { Alert.alert('Yedek alınamadı','Panoya erişim başarısız oldu.'); }
  }
  async function restoreFromClipboard() {
    try {
      const raw=await Clipboard.getStringAsync();
      const restored=await restoreBackup(raw);
      Alert.alert('Yedeği geri yükle', 'Mevcut uygulama verileri önce ayrı bir kurtarma kopyasına alınacak, ardından yedek yüklenecek.',[
        {text:'Vazgeç',style:'cancel'}, {text:'Geri yükle',style:'destructive',onPress:async()=>{
          try { await saveRestoreCheckpoint(dataRef.current); setData(restored); Alert.alert('Yedek yüklendi','Önceki kayıt ayrıca kurtarma kopyasına alındı.'); }
          catch { Alert.alert('Geri yükleme durduruldu','Mevcut kayıt için güvenlik kopyası alınamadı. Hiçbir veri değiştirilmedi.'); }
        }}
      ]);
    } catch (error) { Alert.alert('Yedek okunamadı',error instanceof Error?error.message:'Panoda geçerli bir yedek yok.'); }
  }
  async function copyCorruptRecovery() {
    try {
      const raw=await getCorruptBackup();
      if (!raw) { Alert.alert('Kurtarma kopyası yok','Bozuk kayıt yedeği bulunamadı.'); return; }
      await Clipboard.setStringAsync(raw);
      Alert.alert('Kurtarma kopyası alındı','Panodaki metni ayrı ve güvenli bir dosyaya kaydet. Bu dosya otomatik onarılmış değildir.');
    } catch { Alert.alert('Kopyalama başarısız','Telefon hafızasındaki kurtarma kopyası okunamadı.'); }
  }
  async function showAiOwner() {
    try { const userId=await getAiOwnerId(); setAiOwner(userId ?? ''); Alert.alert('Tek kullanıcı AI hesabı',userId ? `Anonim kullanıcı kimliğin:\n${userId}\n\nBu kimlik sunucu tarafında izinli kullanıcı olarak tanımlanmalı.` : 'Önce Supabase adresi ve anonim anahtarı uygulamaya ekle.'); }
    catch (e) { Alert.alert('AI hesabı oluşturulamadı',e instanceof Error?e.message:'Bağlantı hatası.'); }
  }

  if (!ready) return <SafeAreaView style={styles.safe}><View style={styles.loading}><Text style={styles.logoMark}>Y</Text><Text style={styles.title}>YKS AI COACH</Text><Text style={styles.subtle}>Kişisel çalışma alanın hazırlanıyor…</Text></View></SafeAreaView>;
  if (loadError) return <SafeAreaView style={styles.safe}><View style={styles.loading}><Text style={styles.logoMark}>!</Text><Text style={styles.title}>Veriler açılamadı</Text><Text style={[styles.subtle,{textAlign:'center',paddingHorizontal:24}]}>{loadError}</Text><Text style={[styles.subtle,{textAlign:'center',paddingHorizontal:24}]}>Verilerin kaybolmaması için boş bir profil açılmadı ve mevcut kayıtların üzerine yazılmadı.</Text><AppButton title="Kurtarma kopyasını panoya al" secondary onPress={copyCorruptRecovery}/><AppButton title="Yeniden dene" onPress={retryLoad}/></View></SafeAreaView>;

  if (!data.hasCompletedSetup) return <SafeAreaView style={styles.safe}><StatusBar barStyle="light-content" backgroundColor={C.bg}/><Onboarding name={setupName} setName={setSetupName} tyt={setupTyt} setTyt={setSetupTyt} ayt={setupAyt} setAyt={setSetupAyt} onStart={finishSetup}/></SafeAreaView>;

  return <SafeAreaView style={styles.safe} edges={['top','left','right']}>
    <StatusBar barStyle="light-content" backgroundColor={C.bg}/>
    <View style={styles.topBar}><View><Text style={styles.brand}>YKS <Text style={{color:C.blue}}>AI</Text> COACH</Text><Text style={styles.topSubtitle}>{data.profile.examYear} · SAYISAL ODAKLI</Text></View><View style={styles.topAvatar}><Text style={styles.topAvatarText}>AI</Text></View></View>
    {saveError ? <View style={styles.errorStrip}><Text style={styles.errorStripText}>{saveError}</Text></View> : null}
    <View style={{flex:1}}>
      {tab==='home' && <HomeScreen data={data} tasks={todayTasks} taskProgress={taskProgress} completedMinutes={completedMinutes} completedTopics={completedTopics} activeTopics={activeTopics} lastExam={lastTytExam} onOpen={setTab} onToggleTask={toggleTask} onMakePlan={makePlan}/>}
      {tab==='plan' && <PlanScreen tasks={todayTasks} targetMinutes={data.profile.dailyMinutes} completedMinutes={completedMinutes} onToggle={toggleTask} onRegenerate={makePlan} planBusy={planBusy} aiConfigured={aiConfigured}/>}
      {tab==='topics' && <TopicsScreen selectedSubject={selectedSubject} setSelectedSubject={setSelectedSubject} search={topicSearch} setSearch={setTopicSearch} examFilter={topicExamFilter} setExamFilter={setTopicExamFilter} data={data} isActive={isTopicActive} onCycle={cycleTopic} onConfidence={changeConfidence} onFocus={toggleTopicFocus}/>}
      {tab==='exams' && <ExamsScreen exams={data.exams} onAdd={()=>{setScanNote('');setExamInputs({});setExamTitle('');setExamModal(true)}} onScan={scanExamFile} scanBusy={scanBusy} aiConfigured={aiConfigured}/>}
      {tab==='coach' && <CoachScreen messages={data.chat} reports={buildLocalCoachReport(data)} input={chatInput} setInput={setChatInput} onSend={sendChat} sending={sending} isAiConfigured={aiConfigured}/>}
      {tab==='settings' && <SettingsScreen data={data} onProfile={patchProfile} onBackup={copyBackup} onRestore={restoreFromClipboard} onOwner={showAiOwner} aiConfigured={aiConfigured} aiOwner={aiOwner} onReset={()=>Alert.alert('Tüm veriler silinsin mi?','Bu işlem konu ilerlemeni, denemelerini ve program geçmişini siler.',[{text:'Vazgeç',style:'cancel'},{text:'Sil',style:'destructive',onPress:()=>setData(createInitialState())}])}/>}
    </View>
    <View style={styles.bottomNav}>{TAB_ITEMS.map(item=><Pressable key={item.id} onPress={()=>setTab(item.id)} style={styles.navItem}><Text style={[styles.navIcon,tab===item.id&&styles.navIconActive]}>{item.icon}</Text><Text style={[styles.navLabel,tab===item.id&&styles.navLabelActive]}>{item.label}</Text>{tab===item.id?<View style={styles.navActiveDot}/>:null}</Pressable>)}</View>
    <ExamModal visible={examModal} onClose={()=>setExamModal(false)} type={examType} setType={setExamType} title={examTitle} setTitle={setExamTitle} rows={examRows} inputs={examInputs} setInputs={setExamInputs} onSave={saveExam} scanNote={scanNote}/>
  </SafeAreaView>;
}

function Onboarding({name,setName,tyt,setTyt,ayt,setAyt,onStart}: {name:string;setName:(v:string)=>void;tyt:string;setTyt:(v:string)=>void;ayt:string;setAyt:(v:string)=>void;onStart:()=>void}) {
  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={styles.onboarding} keyboardShouldPersistTaps="handled">
    <View style={styles.logoTile}><Text style={styles.logoMark}>Y</Text></View>
    <Text style={styles.eyebrow}>TEK KİŞİLİK · ANDROID ODAKLI</Text><Text style={styles.onboardingTitle}>YKS hazırlığını{`\n`}veriye dayandır.</Text>
    <Text style={styles.bodyText}>Bu uygulama yalnızca senin çalışma kayıtların için tasarlandı. Verilerin önce telefonunda saklanır; AI bağlantısı kurulu değilken de konu ve program takibi çalışır.</Text>
    <Card style={{gap:14}}>
      <Text style={styles.cardTitle}>Başlangıç profilin</Text>
      <Field label="Uygulamada görünecek ad (isteğe bağlı)" value={name} onChange={setName} placeholder="Öğrenci"/>
      <Field label="Son TYT netin (isteğe bağlı)" value={tyt} onChange={setTyt} placeholder="Örn. 60" keyboardType="decimal-pad" suffix="net"/>
      <Field label="Son AYT netin (isteğe bağlı)" value={ayt} onChange={setAyt} placeholder="Henüz girmediysen boş bırak" keyboardType="decimal-pad" suffix="net"/>
      <View style={styles.preferenceBox}><Text style={styles.preferenceTitle}>Başlangıç tercihleri</Text><Text style={styles.preferenceText}>Günlük 5 saat · TYT Matematik ağırlıklı · Türkçe yalnızca paragraf · AYT Fen açık · AYT Matematik şimdilik kapalı · Sayısal ilk 100 bin hedefi</Text></View>
      <AppButton title="Kişisel çalışma alanımı oluştur" onPress={onStart}/>
    </Card>
    <Text style={styles.finePrint}>Bu bilgiler Ayarlar bölümünden daha sonra değiştirilebilir. İlk açılıştaki hedefler önerilen başlangıç ayarlarıdır.</Text>
  </ScrollView></KeyboardAvoidingView>;
}

function HomeScreen({data,tasks,taskProgress,completedMinutes,completedTopics,activeTopics,lastExam,onOpen,onToggleTask,onMakePlan}: {data:AppState;tasks:StudyTask[];taskProgress:{completed:number;total:number;ratio:number};completedMinutes:number;completedTopics:number;activeTopics:number;lastExam?:MockExam;onOpen:(tab:Tab)=>void;onToggleTask:(id:string)=>void;onMakePlan:()=>void}) {
  return <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
    <Text style={styles.dateText}>{niceDate()}</Text><Text style={styles.greeting}>Bugün küçük ama net ilerle.</Text>
    <View style={styles.heroCard}>
      <View style={styles.heroTop}><View><Text style={styles.heroKicker}>GÜNLÜK ÇALIŞMA HEDEFİ</Text><Text style={styles.heroValue}>{hoursLabel(data.profile.dailyMinutes)}</Text></View><View style={styles.heroRing}><Text style={styles.ringValue}>{Math.round(taskProgress.ratio*100)}%</Text><Text style={styles.ringLabel}>tamamlandı</Text></View></View>
      <ProgressBar value={taskProgress.ratio}/><View style={styles.heroBottom}><Text style={styles.heroMeta}>{hoursLabel(completedMinutes)} tamamlandı</Text><Text style={styles.heroMeta}>{taskProgress.completed}/{taskProgress.total} görev</Text></View>
    </View>
    <View style={styles.statsGrid}>
      <Card style={styles.statCard}><Text style={styles.statLabel}>SON TYT NETİ</Text><Text style={styles.statValue}>{lastExam?.type==='TYT'?formatNet(lastExam.totalNet):data.profile.currentTytNet===null?'—':formatNet(data.profile.currentTytNet)}</Text><Text style={styles.statHint}>{lastExam?.type==='TYT'?'Son kayıtlı deneme':'Profil başlangıç değeri'}</Text></Card>
      <Card style={styles.statCard}><Text style={styles.statLabel}>KONU İLERLEMESİ</Text><Text style={styles.statValue}>{completedTopics}<Text style={styles.statUnit}>/{activeTopics}</Text></Text><Text style={styles.statHint}>tamamlandı / çalışma listesi</Text></Card>
    </View>
    <SectionTitle title="Bugünün programı" right={<Pressable onPress={()=>onOpen('plan')}><Text style={styles.linkText}>Tümünü gör ›</Text></Pressable>}/>
    {tasks.length===0 ? <Card><Text style={styles.bodyText}>Bugün için görev bulunamadı.</Text><AppButton title="Program oluştur" onPress={onMakePlan}/></Card> : tasks.slice(0,4).map(task=><TaskRow key={task.id} task={task} onToggle={()=>onToggleTask(task.id)}/>)}
    {tasks.length>0 && taskProgress.completed<taskProgress.total ? <AppButton title="Programa devam et" onPress={()=>onOpen('plan')}/> : null}
    <Card style={styles.coachCard}><View style={styles.inlineBetween}><Text style={styles.cardTitle}>Koç notu</Text><Text style={styles.localBadge}>YEREL ANALİZ</Text></View><Text style={styles.bodyText}>Program, konu durumlarına ve çalışma sürene göre telefonda hazırlanıyor. AI sunucusu bağlı değilse uygulama bunu AI yanıtı gibi göstermiyor.</Text><Pressable onPress={()=>onOpen('coach')}><Text style={styles.linkText}>Koç değerlendirmesini aç ›</Text></Pressable></Card>
    <Text style={styles.finePrint}>Tarihsel konu soru sayıları yalnızca geçmiş dağılımı gösterir; gelecek sınav için garanti değildir.</Text>
  </ScrollView>;
}

function TaskRow({task,onToggle}: {task:StudyTask;onToggle:()=>void}) {
  return <Card style={styles.taskCard}><View style={styles.taskIcon}><Text style={styles.taskIconText}>{task.kind==='learn'?'Ö':task.kind==='revision'?'T':'S'}</Text></View><View style={{flex:1,gap:4}}><Text style={styles.taskSubject}>{task.subjectName} · {kindLabel(task.kind)}</Text><Text style={[styles.taskTitle,task.completed&&styles.completedText]}>{task.title}</Text><Text style={styles.taskMeta}>{task.plannedMinutes} dakika</Text>{task.reason?<Text style={styles.taskMeta}>{task.reason}</Text>:null}</View><Pressable accessibilityRole="checkbox" accessibilityState={{checked:task.completed}} onPress={onToggle} style={[styles.checkButton,task.completed&&styles.checkButtonDone]}><Text style={styles.checkButtonText}>{task.completed?'✓':'○'}</Text></Pressable></Card>;
}

function PlanScreen({tasks,targetMinutes,completedMinutes,onToggle,onRegenerate,planBusy,aiConfigured}: {tasks:StudyTask[];targetMinutes:number;completedMinutes:number;onToggle:(id:string)=>void;onRegenerate:()=>void;planBusy:boolean;aiConfigured:boolean}) {
  const progress=getTaskProgress(tasks);
  return <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
    <Text style={styles.dateText}>{niceDate()}</Text><Text style={styles.screenTitle}>Günlük program</Text>
    <Card style={styles.summaryCard}><View style={styles.inlineBetween}><Text style={styles.cardTitle}>Günlük ilerleme</Text><Text style={styles.blueText}>{Math.round(progress.ratio*100)}%</Text></View><ProgressBar value={progress.ratio}/><View style={styles.inlineBetween}><Text style={styles.mutedText}>{hoursLabel(completedMinutes)} tamamlandı</Text><Text style={styles.mutedText}>{hoursLabel(targetMinutes)} hedef</Text></View></Card>
    <View style={styles.inlineBetween}><Text style={styles.sectionTitle}>Görev listesi ({tasks.length})</Text><AppButton title={planBusy?'Hazırlanıyor…':aiConfigured?'AI ile yenile':'Yerel planı yenile'} onPress={onRegenerate} secondary compact disabled={planBusy}/></View>
    {tasks.map(task=><TaskRow key={task.id} task={task} onToggle={()=>onToggle(task.id)}/>)}
    <Card style={styles.noteCard}><Text style={styles.cardTitle}>Planlama mantığı</Text><Text style={styles.bodyText}>{aiConfigured?'AI koç; açık konularını, güven puanlarını, çalışma süreni ve son denemelerini dikkate alarak öneri üretir. Uygulama konu izinlerini, süre toplamını ve günlük yük sınırını ayrıca doğrular.':'AI sunucusu bağlı değil. Program; konu durumları, geçmiş sıklık ve günlük çalışma sürene göre cihazda oluşturuluyor.'} Her durumda günlük toplam süre uygulama tarafından sınırlandırılır.</Text></Card>
  </ScrollView>;
}

function TopicsScreen({selectedSubject,setSelectedSubject,search,setSearch,examFilter,setExamFilter,data,isActive,onCycle,onConfidence,onFocus}: {selectedSubject:string;setSelectedSubject:(v:string)=>void;search:string;setSearch:(v:string)=>void;examFilter:'ALL'|'TYT'|'AYT';setExamFilter:(v:'ALL'|'TYT'|'AYT')=>void;data:AppState;isActive:(id:string)=>boolean;onCycle:(id:string)=>void;onConfidence:(id:string,d:number)=>void;onFocus:(id:string)=>void}) {
  const subjects=CATALOG.filter(s=>examFilter==='ALL'||s.exam===examFilter);
  const current=CATALOG.find(s=>s.id===selectedSubject) ?? subjects[0];
  const visible=current ? TOPICS.filter(t=>t.subjectId===current.id && t.name.toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR'))) : [];
  return <View style={{flex:1}}><ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
    <Text style={styles.screenTitle}>Konu takip sistemi</Text><Text style={styles.bodyText}>Bir konuya dokunarak durumunu sırayla değiştir. Güven puanını da ayrı takip et.</Text>
    <View style={styles.chipRow}><Chip label="Tümü" active={examFilter==='ALL'} onPress={()=>{setExamFilter('ALL');setSelectedSubject('tyt-matematik')}}/><Chip label="TYT" active={examFilter==='TYT'} onPress={()=>{setExamFilter('TYT');setSelectedSubject('tyt-matematik')}}/><Chip label="AYT" active={examFilter==='AYT'} onPress={()=>{setExamFilter('AYT');setSelectedSubject('ayt-fizik')}}/></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.subjectChipRow}>{subjects.map(s=><Chip key={s.id} label={`${s.exam} ${s.name}`} active={s.id===current?.id} onPress={()=>setSelectedSubject(s.id)}/>)}</ScrollView>
    <TextInput value={search} onChangeText={setSearch} placeholder="Konu ara…" placeholderTextColor={C.faint} style={styles.searchInput}/>
    {current ? <Card style={styles.subjectSummary}><View style={styles.inlineBetween}><Text style={styles.cardTitle}>{current.exam} {current.name}</Text><Text style={styles.mutedText}>{current.topics.length} konu</Text></View><Text style={styles.subjectMeta}>Kaynak: Ünikazan PDF · s. {current.sourcePage} · 2018–2026</Text><Text style={styles.subjectMeta}>{current.topics.filter((_,i)=>isActive(`${current.id}-${i+1}`)).length} konu kişisel programa dâhil</Text></Card> : null}
    {visible.map(topic=>{
      const p=data.progress[topic.id]; const status=p?.status ?? 'not_started'; const active=isActive(topic.id);
      return <Card key={topic.id} style={styles.topicCard}>
        <View style={styles.inlineBetween}><Text style={styles.topicTitle}>{topic.name}</Text><Text style={styles.topicFrequency}>{topic.historicalCount===undefined?'—':topic.historicalCount} soru</Text></View>
        <View style={styles.inlineBetween}><Text style={styles.topicStatus}>{statusLabel(status)}</Text><Pressable onPress={()=>onFocus(topic.id)}><Text style={[styles.linkText,{color:active?C.green:C.blue}]}>{active?'✓ Programda':'＋ Plana al'}</Text></Pressable></View>
        <View style={styles.topicFooter}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={styles.topicStatus}>Güven</Text><Pressable onPress={()=>onConfidence(topic.id,-1)} style={styles.confButton}><Text style={styles.confText}>−</Text></Pressable><Text style={styles.confValue}>{p?.confidence ?? 3}/5</Text><Pressable onPress={()=>onConfidence(topic.id,1)} style={styles.confButton}><Text style={styles.confText}>＋</Text></Pressable></View><AppButton title="Durumu değiştir" onPress={()=>onCycle(topic.id)} secondary compact/></View>
      </Card>;
    })}
    {!visible.length ? <Text style={styles.mutedText}>Bu aramada konu bulunamadı.</Text> : null}
    <Text style={styles.finePrint}>Soru sayıları kaynak PDF’de 2018–2026 toplamıdır. Kaynak sayfasındaki adlandırmalar esas alınmıştır; konu toplamı gelecek sınavda çıkacak soru sayısı anlamına gelmez.</Text>
  </ScrollView></View>;
}

function ExamsScreen({exams,onAdd,onScan,scanBusy,aiConfigured}: {exams:MockExam[];onAdd:()=>void;onScan:()=>void;scanBusy:boolean;aiConfigured:boolean}) {
  const ordered=[...exams].sort((a,b)=>b.date.localeCompare(a.date));
  const tyts=ordered.filter(x=>x.type==='TYT'); const ayts=ordered.filter(x=>x.type==='AYT');
  return <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
    <View style={{gap:10}}><View><Text style={styles.screenTitle}>Deneme merkezi</Text><Text style={styles.bodyText}>Netlerini kaydet, gelişim çizgini izle.</Text></View><View style={styles.inlineBetween}><AppButton title="＋ Elle giriş" onPress={onAdd} compact/><AppButton title={scanBusy?'Dosya okunuyor…':'Fotoğraf / PDF oku'} onPress={onScan} secondary compact disabled={scanBusy}/></View>{!aiConfigured?<Text style={styles.finePrint}>Dosya okuma için AI sunucu bağlantısı gerekir. Manuel deneme girişi çevrimdışı çalışır.</Text>:<Text style={styles.finePrint}>Seçtiğin dosya analiz için Supabase sunucuna ve oradan OpenAI hizmetine gönderilir. Kaydetmeden önce bütün sayıları sen kontrol edersin.</Text>}</View>
    <View style={styles.statsGrid}><Card style={styles.statCard}><Text style={styles.statLabel}>TYT KAYDI</Text><Text style={styles.statValue}>{tyts.length}</Text><Text style={styles.statHint}>deneme</Text></Card><Card style={styles.statCard}><Text style={styles.statLabel}>AYT KAYDI</Text><Text style={styles.statValue}>{ayts.length}</Text><Text style={styles.statHint}>deneme</Text></Card></View>
    {ordered.length===0 ? <Card><Text style={styles.cardTitle}>Henüz deneme kaydı yok</Text><Text style={styles.bodyText}>İlk kaydında doğru, yanlış ve boş sayılarını gir. Net hesabı otomatik yapılacak.</Text><AppButton title="İlk denemeyi ekle" onPress={onAdd}/></Card> : ordered.map(exam=><Card key={exam.id} style={styles.examCard}><View style={styles.inlineBetween}><View><Text style={styles.examTag}>{exam.type} · {exam.date}</Text><Text style={styles.cardTitle}>{exam.title}</Text></View><Text style={styles.examNet}>{formatNet(exam.totalNet)}</Text></View><View style={styles.examDivider}/><View style={styles.resultGrid}>{exam.results.map(r=><View key={r.name} style={styles.resultItem}><Text style={styles.resultName}>{r.name}</Text><Text style={styles.resultNet}>{formatNet(r.net)}</Text><Text style={styles.resultMeta}>{r.correct}D · {r.wrong}Y · {r.blank}B</Text></View>)}</View></Card>)}
    {ordered.length>1 ? <Card><Text style={styles.cardTitle}>Son iki kayıt</Text><Text style={styles.bodyText}>{ordered[0].type===ordered[1].type ? `${ordered[0].type} net farkı: ${formatNet(ordered[0].totalNet-ordered[1].totalNet)}` : 'Farklı sınav türleri olduğu için toplam netler doğrudan karşılaştırılmıyor.'}</Text><Text style={styles.finePrint}>Derslerin soru sayıları farklı olduğundan yalnızca aynı sınav türü ve benzer denemeler karşılaştırılmalı.</Text></Card>:null}
  </ScrollView>;
}

function CoachScreen({messages,reports,input,setInput,onSend,sending,isAiConfigured}: {messages:AppState['chat'];reports:string[];input:string;setInput:(v:string)=>void;onSend:()=>void;sending:boolean;isAiConfigured:boolean}) {
  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined} keyboardVerticalOffset={80}><ScrollView style={styles.screen} contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
    <View style={styles.inlineBetween}><View><Text style={styles.screenTitle}>Kişisel koç</Text><Text style={styles.bodyText}>İlerlemeni değerlendir, planını sorgula.</Text></View><Text style={isAiConfigured?styles.aiBadge:styles.localBadge}>{isAiConfigured?'AI AYARI VAR':'YEREL MOD'}</Text></View>
    <Card style={styles.coachCard}><Text style={styles.cardTitle}>Son durum değerlendirmesi</Text>{reports.map((line,i)=><View key={i} style={styles.reportLine}><Text style={styles.bullet}>•</Text><Text style={styles.bodyText}>{line}</Text></View>)}</Card>
    <Text style={styles.sectionTitle}>Koça mesaj gönder</Text>
    {messages.length===0 ? <Card><Text style={styles.bodyText}>Örnek: “Matematikte nasıl bir sırayla ilerlemeliyim?” veya “Son denememdeki gelişimi yorumla.”</Text></Card> : messages.slice(-16).map(m=><View key={m.id} style={[styles.chatBubble,m.role==='user'?styles.userBubble:styles.assistantBubble]}><Text style={styles.chatRole}>{m.role==='user'?'SEN':m.source==='ai'?'AI KOÇ':'YEREL KOÇ'}</Text><Text style={styles.chatText}>{m.text}</Text></View>)}
  </ScrollView><View style={styles.chatComposer}><TextInput value={input} onChangeText={setInput} placeholder="Mesajını yaz…" placeholderTextColor={C.faint} style={styles.chatInput} multiline/><AppButton title={sending?'…':'Gönder'} onPress={onSend} compact disabled={sending||!input.trim()}/></View></KeyboardAvoidingView>;
}

function SettingsScreen({data,onProfile,onBackup,onRestore,onOwner,aiConfigured,aiOwner,onReset}: {data:AppState;onProfile:(p:Partial<AppState['profile']>)=>void;onBackup:()=>void;onRestore:()=>void;onOwner:()=>void;aiConfigured:boolean;aiOwner:string;onReset:()=>void}) {
  const [rank,setRank]=useState(String(data.profile.targetRank));
  return <ScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
    <Text style={styles.screenTitle}>Ayarlar</Text>
    <Card style={{gap:14}}><Text style={styles.cardTitle}>Çalışma hedefleri</Text><View><Text style={styles.fieldLabel}>Günlük çalışma süresi</Text><View style={styles.chipRow}>{[120,180,240,300,360,420,480].map(m=><Chip key={m} label={`${m/60} saat`} active={data.profile.dailyMinutes===m} onPress={()=>onProfile({dailyMinutes:m})}/>)}</View></View>
      <Field label="Hedef sıralama" value={rank} onChange={setRank} keyboardType="number-pad" suffix="sıra"/>
      <AppButton title="Sıralama hedefini kaydet" onPress={()=>onProfile({targetRank:Math.max(1,Number(rank)||100000)})} secondary compact/>
      <View style={styles.settingRow}><View style={{flex:1}}><Text style={styles.cardTitle}>AYT Matematik</Text><Text style={styles.mutedText}>Şimdilik kapalı tut; hazır olduğunda aç.</Text></View><Chip label={data.profile.includeAytMath?'Açık':'Kapalı'} active={data.profile.includeAytMath} onPress={()=>onProfile({includeAytMath:!data.profile.includeAytMath})}/></View>
      <View style={styles.settingRow}><View style={{flex:1}}><Text style={styles.cardTitle}>Türkçe çalışma tercihi</Text><Text style={styles.mutedText}>Yalnızca paragraf</Text></View><Text style={styles.greenText}>Aktif</Text></View>
    </Card>
    <Card style={{gap:12}}><Text style={styles.cardTitle}>Tek cihaz ve veri güvenliği</Text><Text style={styles.bodyText}>Konu durumları, programlar, denemeler ve sohbet kayıtları önce bu Android cihazında tutulur. Uygulamayı silmeden veya telefonu değiştirmeden önce yedek al.</Text><AppButton title="Yedeği panoya kopyala" onPress={onBackup} secondary/><AppButton title="Panodaki yedeği geri yükle" onPress={onRestore} secondary/><Text style={styles.finePrint}>Yedek kişisel çalışma verilerini içerir; herkese açık yere yapıştırma.</Text></Card>
    <Card style={{gap:10}}><View style={styles.inlineBetween}><Text style={styles.cardTitle}>AI sunucu bağlantısı</Text><Text style={aiConfigured?styles.aiBadge:styles.localBadge}>{aiConfigured?'YAPILANDIRILMIŞ':'KURULMADI'}</Text></View><Text style={styles.bodyText}>OpenAI anahtarı Android uygulamasına konmaz. AI çağrısı yalnızca Supabase Edge Function üzerinden yapılır. Bu tek kullanıcı hesabının kimliği sunucu tarafında izinli kullanıcı olarak tanımlanır.</Text><AppButton title="AI kullanıcı kimliğimi göster" onPress={onOwner} secondary compact/>{aiOwner? <Text style={styles.finePrint}>Kimlik: {aiOwner}</Text>:null}</Card>
    <Card style={{gap:12}}><Text style={styles.cardTitle}>Uygulama bilgisi</Text><Text style={styles.mutedText}>YKS AI COACH · v0.3.0 · Veri şeması v2</Text><Text style={styles.mutedText}>{TOPICS.length} konu · {CATALOG.length} ders · 2018–2026 kaynak aralığı</Text><AppButton title="Tüm uygulama verilerini sıfırla" onPress={onReset} danger secondary/></Card>
    <Text style={styles.finePrint}>Bu uygulama kişisel çalışma aracıdır; sınav sonucu veya yerleştirme garantisi vermez.</Text>
  </ScrollView>;
}

function ExamModal({visible,onClose,type,setType,title,setTitle,rows,inputs,setInputs,onSave,scanNote}: {visible:boolean;onClose:()=>void;type:'TYT'|'AYT';setType:(v:'TYT'|'AYT')=>void;title:string;setTitle:(v:string)=>void;rows:{name:string;max:number}[];inputs:Record<string,{correct:string;wrong:string;blank:string}>;setInputs:(v:Record<string,{correct:string;wrong:string;blank:string}>)=>void;onSave:()=>void;scanNote:string}) {
  function update(name:string,key:'correct'|'wrong'|'blank',value:string) { setInputs({...inputs,[name]:{correct:'0',wrong:'0',blank:'',...inputs[name],[key]:value}}); }
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}><SafeAreaView style={styles.modalSafe}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
    <View style={styles.inlineBetween}><Text style={styles.screenTitle}>Deneme kaydı</Text><Pressable onPress={onClose}><Text style={styles.linkText}>Kapat</Text></Pressable></View>
    <View style={styles.chipRow}><Chip label="TYT" active={type==='TYT'} onPress={()=>setType('TYT')}/><Chip label="AYT" active={type==='AYT'} onPress={()=>setType('AYT')}/></View>
    <Field label="Deneme adı" value={title} onChange={setTitle} placeholder={`${type} denemesi`}/>
    {scanNote?<Card style={{backgroundColor:'#29251D',borderColor:'#6B5734'}}><Text style={{color:C.amber,fontSize:11,fontWeight:'900'}}>OKUMA KONTROLÜ</Text><Text style={styles.bodyText}>{scanNote}</Text></Card>:null}<Text style={styles.sectionTitle}>Ders sonuçları</Text>
    {rows.map(row=><Card key={row.name} style={{gap:10}}><View style={styles.inlineBetween}><Text style={styles.cardTitle}>{row.name}</Text><Text style={styles.mutedText}>{row.max} soru</Text></View><View style={styles.scoreRow}><Field label="Doğru" value={inputs[row.name]?.correct ?? ''} onChange={v=>update(row.name,'correct',v)} placeholder="0" keyboardType="decimal-pad"/><Field label="Yanlış" value={inputs[row.name]?.wrong ?? ''} onChange={v=>update(row.name,'wrong',v)} placeholder="0" keyboardType="decimal-pad"/><Field label="Boş" value={inputs[row.name]?.blank ?? ''} onChange={v=>update(row.name,'blank',v)} placeholder="Oto" keyboardType="decimal-pad"/></View></Card>)}
    <Text style={styles.finePrint}>Boş alanını boş bırakırsan kalan soru sayısından otomatik hesaplanır. Net = doğru − yanlış / 4.</Text><AppButton title="Denemeyi kaydet" onPress={onSave}/>
  </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>;
}

export default function App() { return <SafeAreaProvider><MainApp/></SafeAreaProvider>; }

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:C.bg}, loading:{flex:1,alignItems:'center',justifyContent:'center',gap:10}, logoMark:{width:54,height:54,borderRadius:18,backgroundColor:C.blueDark,color:C.blue,textAlign:'center',textAlignVertical:'center',fontSize:30,fontWeight:'900',overflow:'hidden'},
  title:{color:C.text,fontSize:20,fontWeight:'900'},subtle:{color:C.muted,fontSize:13},topBar:{paddingHorizontal:20,paddingTop:8,paddingBottom:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},brand:{color:C.text,fontSize:18,fontWeight:'900',letterSpacing:1.1},topSubtitle:{color:C.faint,fontSize:9,fontWeight:'800',letterSpacing:1.8,marginTop:4},topAvatar:{width:38,height:38,borderRadius:13,backgroundColor:C.blueDark,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#3A5680'},topAvatarText:{color:C.blue,fontWeight:'900'},errorStrip:{backgroundColor:'#4B272B',paddingHorizontal:16,paddingVertical:8},errorStripText:{color:'#FFD1D1',fontSize:11},
  screen:{flex:1,backgroundColor:C.bg},screenContent:{paddingHorizontal:18,paddingTop:8,paddingBottom:28,gap:14},dateText:{color:C.muted,fontSize:12,textTransform:'capitalize'},greeting:{color:C.text,fontSize:24,fontWeight:'900',marginTop:-8},screenTitle:{color:C.text,fontSize:25,fontWeight:'900'},
  heroCard:{padding:18,borderRadius:22,backgroundColor:'#1A2C49',borderWidth:1,borderColor:'#344E74',gap:14},heroTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},heroKicker:{color:'#A9C7F3',fontSize:10,fontWeight:'900',letterSpacing:1.3},heroValue:{color:'#FFFFFF',fontSize:34,fontWeight:'900',marginTop:6},heroRing:{width:70,height:70,borderRadius:35,borderWidth:3,borderColor:C.blue,alignItems:'center',justifyContent:'center'},ringValue:{color:'#FFF',fontSize:18,fontWeight:'900'},ringLabel:{color:'#CAD8EE',fontSize:8},progressTrack:{height:8,backgroundColor:'#334965',borderRadius:9,overflow:'hidden'},progressFill:{height:8,backgroundColor:C.blue,borderRadius:9},heroBottom:{flexDirection:'row',justifyContent:'space-between'},heroMeta:{color:'#C4D2E6',fontSize:11,fontWeight:'700'},
  statsGrid:{flexDirection:'row',gap:10},card:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:17,padding:15,gap:8},statCard:{flex:1,minHeight:104,justifyContent:'space-between'},statLabel:{color:C.faint,fontSize:9,fontWeight:'900',letterSpacing:1.2},statValue:{color:C.text,fontSize:26,fontWeight:'900'},statUnit:{fontSize:14,color:C.muted,fontWeight:'700'},statHint:{color:C.muted,fontSize:10},sectionRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},sectionTitle:{color:C.text,fontSize:16,fontWeight:'900'},
  button:{backgroundColor:C.blue,paddingHorizontal:16,paddingVertical:13,borderRadius:13,alignItems:'center',justifyContent:'center',minHeight:44},buttonSecondary:{backgroundColor:'#1B2940',borderWidth:1,borderColor:'#3A4C68'},buttonDanger:{backgroundColor:'#2B1B26',borderColor:'#6D354B'},buttonCompact:{minHeight:34,paddingVertical:8,paddingHorizontal:12},buttonText:{color:'#101827',fontSize:13,fontWeight:'900'},buttonTextSecondary:{color:C.blue},linkText:{color:C.blue,fontSize:12,fontWeight:'800'},blueText:{color:C.blue,fontWeight:'900'},greenText:{color:C.green,fontWeight:'900'},
  taskCard:{flexDirection:'row',alignItems:'center',gap:11,padding:12},taskIcon:{width:34,height:34,borderRadius:12,backgroundColor:C.blueDark,alignItems:'center',justifyContent:'center'},taskIconText:{color:C.blue,fontWeight:'900'},taskSubject:{color:C.faint,fontSize:8,fontWeight:'900',letterSpacing:0.7},taskTitle:{color:C.text,fontSize:14,fontWeight:'800'},completedText:{color:C.green,textDecorationLine:'line-through'},taskMeta:{color:C.muted,fontSize:10},checkButton:{width:34,height:34,borderRadius:12,borderWidth:1,borderColor:'#52627C',alignItems:'center',justifyContent:'center'},checkButtonDone:{backgroundColor:'#173D36',borderColor:C.green},checkButtonText:{color:C.text,fontSize:18,fontWeight:'900'},coachCard:{borderColor:'#354766'},inlineBetween:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},cardTitle:{color:C.text,fontSize:14,fontWeight:'900'},bodyText:{color:'#B0BDD0',fontSize:12,lineHeight:18},localBadge:{color:C.amber,fontSize:8,fontWeight:'900',letterSpacing:1.1,backgroundColor:'#3B3022',paddingHorizontal:8,paddingVertical:5,borderRadius:7,overflow:'hidden'},aiBadge:{color:C.green,fontSize:8,fontWeight:'900',letterSpacing:1.1,backgroundColor:'#173A34',paddingHorizontal:8,paddingVertical:5,borderRadius:7,overflow:'hidden'},finePrint:{color:C.faint,fontSize:10,lineHeight:15},
  bottomNav:{flexDirection:'row',backgroundColor:'#0D1422',borderTopWidth:1,borderColor:C.border,paddingTop:8,paddingBottom:7,paddingHorizontal:3},navItem:{flex:1,alignItems:'center',justifyContent:'center',gap:2,minHeight:48},navIcon:{color:C.faint,fontSize:18,fontWeight:'700'},navIconActive:{color:C.blue},navLabel:{color:C.faint,fontSize:8,fontWeight:'700'},navLabelActive:{color:C.blue},navActiveDot:{width:4,height:4,borderRadius:2,backgroundColor:C.blue,marginTop:1},
  onboarding:{padding:22,paddingTop:32,paddingBottom:40,gap:16},logoTile:{marginBottom:2},eyebrow:{color:C.blue,fontSize:10,fontWeight:'900',letterSpacing:1.6},onboardingTitle:{color:C.text,fontSize:34,fontWeight:'900',lineHeight:40},preferenceBox:{backgroundColor:C.panel2,borderRadius:13,padding:12,gap:6},preferenceTitle:{color:C.blue,fontSize:11,fontWeight:'900'},preferenceText:{color:C.muted,fontSize:11,lineHeight:17},fieldLabel:{color:C.muted,fontSize:10,fontWeight:'800'},fieldWrap:{minHeight:45,backgroundColor:'#0D1524',borderWidth:1,borderColor:C.border,borderRadius:12,flexDirection:'row',alignItems:'center',paddingHorizontal:12},fieldInput:{flex:1,color:C.text,fontSize:13,paddingVertical:10},fieldSuffix:{color:C.faint,fontSize:11},
  summaryCard:{gap:12},mutedText:{color:C.muted,fontSize:11},noteCard:{backgroundColor:'#151C2B'},chipRow:{flexDirection:'row',flexWrap:'wrap',gap:7},chip:{paddingHorizontal:11,paddingVertical:8,borderRadius:11,backgroundColor:'#121C2D',borderWidth:1,borderColor:C.border},chipActive:{backgroundColor:'#223A5E',borderColor:'#4B6F9D'},chipText:{color:C.muted,fontSize:10,fontWeight:'800'},chipTextActive:{color:C.blue},subjectChipRow:{gap:7,paddingVertical:4},searchInput:{backgroundColor:'#0D1524',color:C.text,borderWidth:1,borderColor:C.border,borderRadius:12,paddingHorizontal:13,paddingVertical:11,fontSize:12},subjectSummary:{gap:6},subjectMeta:{color:C.faint,fontSize:10},topicCard:{padding:13,gap:9},topicTitle:{color:C.text,fontSize:13,fontWeight:'800',flex:1},topicFrequency:{color:C.amber,fontSize:10,fontWeight:'800'},topicStatus:{color:C.muted,fontSize:10},topicFooter:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:2},confButton:{width:26,height:26,borderRadius:8,alignItems:'center',justifyContent:'center',backgroundColor:C.panel2},confText:{color:C.blue,fontWeight:'900'},confValue:{color:C.text,fontSize:11,fontWeight:'900'},
  examCard:{gap:12},examTag:{color:C.blue,fontSize:9,fontWeight:'900',letterSpacing:1,marginBottom:4},examNet:{color:C.green,fontSize:24,fontWeight:'900'},examDivider:{height:1,backgroundColor:C.border},resultGrid:{flexDirection:'row',flexWrap:'wrap',gap:12},resultItem:{minWidth:'44%',gap:3},resultName:{color:C.muted,fontSize:10},resultNet:{color:C.text,fontSize:16,fontWeight:'900'},resultMeta:{color:C.faint,fontSize:9},
  reportLine:{flexDirection:'row',gap:8,alignItems:'flex-start'},bullet:{color:C.blue,fontSize:15},chatBubble:{maxWidth:'90%',padding:12,borderRadius:15,gap:5,borderWidth:1},userBubble:{alignSelf:'flex-end',backgroundColor:'#203756',borderColor:'#3C5F8A'},assistantBubble:{alignSelf:'flex-start',backgroundColor:C.panel,borderColor:C.border},chatRole:{color:C.blue,fontSize:8,fontWeight:'900',letterSpacing:1},chatText:{color:C.text,fontSize:12,lineHeight:18},chatComposer:{flexDirection:'row',alignItems:'flex-end',gap:8,padding:10,backgroundColor:'#0D1422',borderTopWidth:1,borderColor:C.border},chatInput:{flex:1,maxHeight:100,minHeight:42,backgroundColor:'#111B2C',color:C.text,borderWidth:1,borderColor:C.border,borderRadius:13,paddingHorizontal:12,paddingVertical:10,fontSize:12},
  settingRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},scoreRow:{flexDirection:'row',gap:8},modalSafe:{flex:1,backgroundColor:C.bg},modalContent:{padding:18,paddingBottom:35,gap:14},
});
