import type React from "react";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { PenTool, HelpCircle, Settings, CheckCircle2, AlertTriangle, XCircle, Target, PenLine } from "lucide-react";
import { useExamTimer } from "./hooks/useExamTimer";
import type {
  StudentData,
  Axis,
  SubStatus,
  DrawMode,
  Scores,
  DrawPersisted,
  SavedEvaluation,
  StudentItem,
  ExaminerItem,
} from "./types";
import { useLocalStorage, getLocalStorageItem } from "./hooks/useLocalStorage";
import { Modal } from "./components/Modal";
import { Toast } from "./components/Toast";
import { StudentStep } from "./components/StudentStep";
import { StickyHeader } from "./components/StickyHeader";
import { ExaminerStep } from "./components/ExaminerStep";
import { EvaluationDetails } from "./components/EvaluationDetails";
import { RemarksStep } from "./components/RemarksStep";
import { SignatureStep } from "./components/SignatureStep";
import { DashboardModal } from "./components/DashboardModal";
import { RadarChart } from "./components/RadarChart";
import { ContextHelp } from "./components/ContextHelp";
import { AdminPanel } from "./components/AdminPanel";
import { useEvaluationStats } from "./hooks/useEvaluationStats";
import { formatDate, formatTime, generateId } from "./utils";
import { formatEvaluationLabel, buildEvaluationsHtml } from "./utils/evaluations";

const defaultAxes: Axis[] = [
  { id: "positionnement", label: "Positionnement", max: 3, subItems: [] },
  { id: "presentation", label: "Présentation", max: 3, subItems: [] },
  { id: "methodologie", label: "Méthodologie", max: 4, subItems: [] },
  { id: "precision", label: "Précision", max: 6, subItems: [] },
  { id: "discours", label: "Discours", max: 2, subItems: [] },
];

// Brouillon d'évaluation en cours, sauvegardé automatiquement dans localStorage
// pour limiter les pertes de données en cas de rechargement/fermeture de l'onglet.
type EvaluationDraft = {
  studentData: StudentData;
  axes: Axis[];
  scores: Scores;
  subChecks: Record<string, Record<string, SubStatus>>;
  subComments: Record<string, Record<string, string>>;
  remarksPositive: string;
  remarksImprovement: string;
  drawPersisted: DrawPersisted | null;
};

// Formatage lisible d'une durée en millisecondes (ex: "12 min 34 s")
function formatDurationMs(ms: number): string {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes <= 0) {
    return `${seconds}s`;
  }

  if (minutes < 60) {
    return `${minutes} min ${seconds.toString().padStart(2, "0")} s`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return `${hours} h ${remMinutes.toString().padStart(2, "0")} min`;
}

export function App() {
  const [showHelp, setShowHelp] = useState(false);
  const [isCoordinator, setIsCoordinator] = useState(false);
  const [showCoordModal, setShowCoordModal] = useState(false);
  const [coordCode, setCoordCode] = useState("");
  const [coordError, setCoordError] = useState("");
  const [showPreExitModal, setShowPreExitModal] = useState(false);
  const [preExitNeeds, setPreExitNeeds] = useState<{ students: boolean; questions: boolean; duration: boolean }>(
    { students: false, questions: false, duration: false },
  );

  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  const [showDrawModal, setShowDrawModal] = useState(false);
  const [drawResult, setDrawResult] = useState<DrawPersisted | null>(null);
  const [drawPersisted, setDrawPersisted] = useLocalStorage<DrawPersisted | null>(
    "drawPersisted",
    null,
  );
  const [drawEnabled, setDrawEnabled] = useLocalStorage<boolean>("drawEnabled", false);
  const [drawMode, setDrawMode] = useLocalStorage<DrawMode>("drawMode", "single");
  const [drawGroups, setDrawGroups] = useLocalStorage<
    { id: string; title: string; questions: string[] }[]
  >("drawGroups", []);
  const [drawSingles, setDrawSingles] = useLocalStorage<string[]>("drawSingles", []);
  const [drawListValidated, setDrawListValidated] = useLocalStorage<boolean>(
    "drawListValidated",
    false,
  );

  const [bulkStudentsText, setBulkStudentsText] = useState("");
  const [bulkGroupsText, setBulkGroupsText] = useState("");
  const [bulkSinglesText, setBulkSinglesText] = useState("");

  const step1Ref = useRef<HTMLDivElement | null>(null);
  const step2Ref = useRef<HTMLDivElement | null>(null);
  const step3Ref = useRef<HTMLDivElement | null>(null);
  const step4Ref = useRef<HTMLDivElement | null>(null);
  const signatureSectionRef = useRef<HTMLDivElement | null>(null);
  const studentsSectionRef = useRef<HTMLDivElement | null>(null);
  const questionsSectionRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawing = useRef(false);
  const lastDrawSignatureRef = useRef<string | null>(null);
  const isLoadingEvaluation = useRef(false);

  const initialUe = getLocalStorageItem<string>("uePreset", "");
  const initialPromotion = getLocalStorageItem<string>("promotionPreset", "");
  const [examDurationMinutes, setExamDurationMinutes] = useLocalStorage<number>(
    "examDurationMinutes",
    0,
  );

  const [studentList, setStudentList] = useLocalStorage<StudentItem[]>("studentList", []);
  const [studentListValidated, setStudentListValidated] = useLocalStorage<boolean>(
    "studentListValidated",
    false,
  );
  const [defaultExaminer, setDefaultExaminer] = useLocalStorage<ExaminerItem>(
    "defaultExaminer",
    { nom: "", prenom: "" },
  );

  const [studentData, setStudentData] = useState<StudentData>({
    civilite: "",
    nom: "",
    prenom: "",
    evaluator: "",
    evaluatorNom: "",
    evaluatorPrenom: "",
    date: new Date().toISOString().split("T")[0],
    ue: initialUe,
    promotion: initialPromotion,
    questionNum: "",
  });

  useEffect(() => {
    setStudentData(prev => ({
      ...prev,
      evaluatorNom: defaultExaminer.nom.toUpperCase(),
      evaluatorPrenom: defaultExaminer.prenom.toUpperCase(),
    }));
  }, [defaultExaminer]);

  const [axes, setAxes] = useLocalStorage<Axis[]>("axesConfig", defaultAxes);

  const [scores, setScores] = useState<Scores>(() => {
    const savedAxes = getLocalStorageItem<Axis[]>("axesConfig", defaultAxes);
    const init: Scores = {};
    savedAxes.forEach(a => {
      init[a.id] = a.max / 2;
    });
    return init;
  });

  const [touched, setTouched] = useState<Record<string, boolean>>(() => {
    const savedAxes = getLocalStorageItem<Axis[]>("axesConfig", defaultAxes);
    const init: Record<string, boolean> = {};
    savedAxes.forEach(a => {
      init[a.id] = false;
    });
    return init;
  });

  const [subChecks, setSubChecks] = useState<Record<string, Record<string, SubStatus>>>(() => {
    const savedAxes = getLocalStorageItem<Axis[]>("axesConfig", defaultAxes);
    const init: Record<string, Record<string, SubStatus>> = {};
    savedAxes.forEach(a => {
      init[a.id] = {};
      (a.subItems || []).forEach(si => {
        init[a.id][si.id] = "";
      });
    });
    return init;
  });

  const [subComments, setSubComments] = useState<Record<string, Record<string, string>>>(() => {
    const savedAxes = getLocalStorageItem<Axis[]>("axesConfig", defaultAxes);
    const init: Record<string, Record<string, string>> = {};
    savedAxes.forEach(a => {
      init[a.id] = {};
      (a.subItems || []).forEach(si => {
        init[a.id][si.id] = "";
      });
    });
    return init;
  });

  useEffect(() => {
    if (isLoadingEvaluation.current) return;

    const timeoutId = window.setTimeout(() => {
      if (isLoadingEvaluation.current) return;

      setSubChecks(prev => {
        const next: Record<string, Record<string, SubStatus>> = {};
        let hasChange = false;
        axes.forEach(a => {
          const prevAxis = prev[a.id] || {};
          const map: Record<string, SubStatus> = {};
          (a.subItems || []).forEach(si => {
            map[si.id] = prevAxis[si.id] ?? "";
            if (prevAxis[si.id] === undefined) hasChange = true;
          });
          next[a.id] = map;
          if (!prev[a.id]) hasChange = true;
        });
        return hasChange ? next : prev;
      });

      setSubComments(prev => {
        const next: Record<string, Record<string, string>> = {};
        let hasChange = false;
        axes.forEach(a => {
          const prevAxis = prev[a.id] || {};
          const map: Record<string, string> = {};
          (a.subItems || []).forEach(si => {
            map[si.id] = prevAxis[si.id] ?? "";
            if (prevAxis[si.id] === undefined) hasChange = true;
          });
          next[a.id] = map;
          if (!prev[a.id]) hasChange = true;
        });
        return hasChange ? next : prev;
      });

      setTouched(prev => {
        const next: Record<string, boolean> = {};
        let hasChange = false;
        axes.forEach(a => {
          next[a.id] = prev[a.id] ?? false;
          if (prev[a.id] === undefined) hasChange = true;
        });
        return hasChange ? next : prev;
      });
    }, 100);

    return () => window.clearTimeout(timeoutId);
  }, [axes]);

  useEffect(() => {
    if (isLoadingEvaluation.current) return;

    const timeoutId = window.setTimeout(() => {
      if (isLoadingEvaluation.current) return;

      setScores(prev => {
        const next: Scores = { ...prev };
        let hasChange = false;

        axes.forEach(a => {
          if (next[a.id] === undefined) {
            next[a.id] = a.max / 2;
            hasChange = true;
          }
          if (next[a.id] > a.max) {
            next[a.id] = a.max;
            hasChange = true;
          }
        });

        Object.keys(next).forEach(id => {
          if (!axes.find(a => a.id === id)) {
            delete next[id];
            hasChange = true;
          }
        });

        return hasChange ? next : prev;
      });
    }, 100);

    return () => window.clearTimeout(timeoutId);
  }, [axes]);

  const [remarksPositive, setRemarksPositive] = useState("");
  const [remarksImprovement, setRemarksImprovement] = useState("");
  const [signatureImage, setSignatureImage] = useState<string | null>(null);

  const { elapsedMs, remainingMs, isRunning, isOvertime, start: startExamTimer, reset: resetExamTimer } =
    useExamTimer(examDurationMinutes);

  const [savedEvaluations, setSavedEvaluations] = useLocalStorage<SavedEvaluation[]>(
    "savedEvaluations",
    [],
  );
  const [selectedSavedId, setSelectedSavedId] = useState("");
  const [, setExportDateTime] = useState({ date: "", time: "" });
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [loadedStudentKey, setLoadedStudentKey] = useState<string | null>(null);
  const [loadedEvaluation, setLoadedEvaluation] = useState<SavedEvaluation | null>(null);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [evaluationToDelete, setEvaluationToDelete] = useState<SavedEvaluation | null>(null);

  const [showDashboard, setShowDashboard] = useState(false);

  const axesMaxSum = useMemo(
    () => axes.reduce((s, a) => s + a.max, 0),
    [axes],
  );

  const rawTotal = useMemo(
    () => axes.reduce((s, a) => s + (scores[a.id] || 0), 0),
    [axes, scores],
  );

  const total20 = axesMaxSum > 0 ? (rawTotal / axesMaxSum) * 20 : 0;

  const allSubItemsSelected = useMemo(() => {
    for (const a of axes) {
      for (const si of a.subItems || []) {
        const st = subChecks[a.id]?.[si.id] ?? "";
        if (!st) return false;
        if ((st === "NON_ACQUIS" || st === "EN_COURS") && !(subComments[a.id]?.[si.id]?.trim())) {
          return false;
        }
      }
    }
    return true;
  }, [axes, subChecks, subComments]);

  const hasSelectedStudent = !!(studentData.nom.trim() || studentData.prenom.trim());

  const allAxesTouched = useMemo(
    () => axes.every(a => touched[a.id]),
    [axes, touched],
  );

  const someAxesTouched = useMemo(
    () => axes.some(a => touched[a.id]),
    [axes, touched],
  );

  const touchedCount = useMemo(
    () => axes.reduce((count, a) => (touched[a.id] ? count + 1 : count), 0),
    [axes, touched],
  );

  const { totalSubItems, completedSubItems } = useMemo(() => {
    let total = 0;
    let complete = 0;
    axes.forEach(a => {
      const subs = a.subItems || [];
      total += subs.length;
      subs.forEach(si => {
        const status = subChecks[a.id]?.[si.id] ?? "";
        if (status) complete += 1;
      });
    });
    return { totalSubItems: total, completedSubItems: complete };
  }, [axes, subChecks]);

  const hasAnyComment =
    remarksPositive.trim().length > 0 || remarksImprovement.trim().length > 0;

  const commentsReady =
    remarksPositive.trim().length > 0 && remarksImprovement.trim().length > 0;

  const combinedRemarks = useMemo(() => {
    const pos = remarksPositive.trim();
    const imp = remarksImprovement.trim();
    if (!pos && !imp) return "";
    if (pos && imp) {
      return `Points positifs:\n${pos}\n\nAxes d'amélioration:\n${imp}`;
    }
    if (pos) return `Points positifs:\n${pos}`;
    return `Axes d'amélioration:\n${imp}`;
  }, [remarksPositive, remarksImprovement]);

  const signatureReady =
    commentsReady && hasSelectedStudent && allSubItemsSelected && allAxesTouched;

  const studentsEvaluatedCount = savedEvaluations.length;
  const totalStudentsCount = studentList.length;

  const allStudentsEvaluated =
    studentList.length > 0 &&
    studentList.every(s =>
      savedEvaluations.some(ev => ev.student.nom === s.nom && ev.student.prenom === s.prenom),
    );

  const questionsCount =
    drawMode === "single"
      ? drawSingles.length
      : drawGroups.reduce((sum, g) => sum + g.questions.length, 0);

  // --- Sauvegarde automatique du brouillon d'évaluation en cours ---
  useEffect(() => {
    if (!hasSelectedStudent) return;

    const draft: EvaluationDraft = {
      studentData,
      axes,
      scores,
      subChecks,
      subComments,
      remarksPositive,
      remarksImprovement,
      drawPersisted,
    };

    const timeoutId = window.setTimeout(() => {
      try {
        window.localStorage.setItem("currentEvaluationDraft", JSON.stringify(draft));
      } catch {
        // en cas de quota dépassé, on ignore silencieusement
      }
    }, 800);

    return () => window.clearTimeout(timeoutId);
  }, [
    hasSelectedStudent,
    studentData,
    axes,
    scores,
    subChecks,
    subComments,
    remarksPositive,
    remarksImprovement,
    drawPersisted,
  ]);

  // Reprise éventuelle d'un brouillon au chargement de l'application
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("currentEvaluationDraft");
      if (!raw) return;

      const draft = JSON.parse(raw) as EvaluationDraft;
      if (!draft.studentData?.nom && !draft.studentData?.prenom) return;

      const ok = window.confirm(
        `Une évaluation en cours a été retrouvée pour ${draft.studentData.nom} ${draft.studentData.prenom}. Voulez-vous la reprendre ?`,
      );
      if (!ok) return;

      setStudentData(draft.studentData);
      setAxes(draft.axes);
      setScores(draft.scores);
      setSubChecks(draft.subChecks);
      setSubComments(draft.subComments);
      setRemarksPositive(draft.remarksPositive);
      setRemarksImprovement(draft.remarksImprovement);
      setDrawPersisted(draft.drawPersisted);
      setLoadedStudentKey(
        `${draft.studentData.nom}||${draft.studentData.prenom}`,
      );

      const allTouched: Record<string, boolean> = {};
      draft.axes.forEach(a => {
        allTouched[a.id] = true;
      });
      setTouched(allTouched);
    } catch {
      // si le JSON est corrompu, on ignore simplement
    }
  }, []);


  useEffect(() => {
    if (!showDrawModal) return;
    const timer = window.setTimeout(() => setShowDrawModal(false), 4000);
    return () => window.clearTimeout(timer);
  }, [showDrawModal]);

  useEffect(() => {
    const hasUnsavedData =
      hasSelectedStudent &&
      (someAxesTouched || hasAnyComment);

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedData) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasSelectedStudent, someAxesTouched, hasAnyComment]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!hasSelectedStudent) {
        const today = new Date().toISOString().split("T")[0];
        if (studentData.date !== today) {
          setStudentData(prev => ({ ...prev, date: today }));
        }
      }
    }, 60000);

    return () => window.clearInterval(interval);
  }, [hasSelectedStudent, studentData.date]);

  useEffect(() => {
    if (signatureImage) {
      window.setTimeout(() => setShowFinishModal(true), 0);
    }
  }, [signatureImage]);

  const showToastMessage = useCallback((message: string) => {
    setToastMessage(message);
    setShowToast(true);
    window.setTimeout(() => setShowToast(false), 4000);
  }, []);

  const resetScores = useCallback(() => {
    setScores(prev => {
      const next: Scores = { ...prev };
      axes.forEach(a => {
        next[a.id] = Math.round((a.max / 2) * 10) / 10;
      });
      return next;
    });

    setSubChecks(() => {
      const cleared: Record<string, Record<string, SubStatus>> = {};
      axes.forEach(a => {
        cleared[a.id] = {};
        (a.subItems || []).forEach(si => {
          cleared[a.id][si.id] = "";
        });
      });
      return cleared;
    });

    setTouched(() => {
      const init: Record<string, boolean> = {};
      axes.forEach(a => {
        init[a.id] = false;
      });
      return init;
    });
  }, [axes]);

  const resetEvaluationForm = useCallback(() => {
    resetScores();
    resetExamTimer();

    setSubComments(() => {
      const cleared: Record<string, Record<string, string>> = {};
      axes.forEach(a => {
        cleared[a.id] = {};
        (a.subItems || []).forEach(si => {
          cleared[a.id][si.id] = "";
        });
      });
      return cleared;
    });

    setRemarksPositive("");
    setRemarksImprovement("");
    setSignatureImage(null);
    setDrawPersisted(null);
    setLoadedEvaluation(null);

    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [axes, resetScores, setDrawPersisted, resetExamTimer]);

  const saveCurrentEvaluation = useCallback(() => {
    const now = new Date();

    const item: SavedEvaluation = {
      id: generateId(),
      createdAt: now.toISOString(),
      student: {
        civilite: studentData.civilite,
        nom: studentData.nom,
        prenom: studentData.prenom,
      },
      examiner: { nom: studentData.evaluatorNom, prenom: studentData.evaluatorPrenom },
      date: studentData.date,
      ue: studentData.ue,
      promotion: studentData.promotion,
      // on stocke à la fois la version combinée et les deux champs séparés
      remarks: combinedRemarks,
      remarksPositive,
      remarksImprovement,
      // durée réelle de l'épreuve basée sur le chrono (en millisecondes)
      evaluationDurationMs: elapsedMs > 0 ? elapsedMs : undefined,
      signatureImage,
      axes: JSON.parse(JSON.stringify(axes)) as Axis[],
      scores: { ...scores },
      subChecks: JSON.parse(JSON.stringify(subChecks)) as Record<string, Record<string, SubStatus>>,
      subComments: JSON.parse(JSON.stringify(subComments)) as Record<string, Record<string, string>>,
      drawPersisted: drawPersisted
        ? (JSON.parse(JSON.stringify(drawPersisted)) as DrawPersisted)
        : null,
      total20,
    };

    setSavedEvaluations(prev => {
      const filtered = prev.filter(
        ev => !(ev.student.nom === item.student.nom && ev.student.prenom === item.student.prenom),
      );
      return [item, ...filtered];
    });

    // Export HTML automatique de l'évaluation validée
    try {
      const html = buildEvaluationsHtml([item]);
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const [year, month, day] = item.date.split("-");
      const shortYear = year.slice(2);
      const safeNom = item.student.nom.replace(/\s+/g, "_");
      const safePrenom = item.student.prenom.replace(/\s+/g, "_");
      const datePart = `${day}-${month}-${shortYear}`; // proche du format DD/MM/YY mais compatible nom de fichier

      link.href = url;
      link.download = `${safeNom}-${safePrenom}-${datePart}.html`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (err) {
      // En cas d'échec de l'export HTML automatique, on n'empêche pas la sauvegarde
      console.error("Erreur lors de l'export HTML automatique", err);
    }

    setExportDateTime({ date: formatDate(now), time: formatTime(now) });
    setShowFinishModal(false);
    showToastMessage("Évaluation enregistrée avec succès !");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [
    studentData,
    combinedRemarks,
    remarksPositive,
    remarksImprovement,
    signatureImage,
    axes,
    scores,
    subChecks,
    subComments,
    drawPersisted,
    total20,
    elapsedMs,
    setSavedEvaluations,
    showToastMessage,
  ]);

  const loadSavedEvaluation = useCallback(
    (id: string) => {
      const s = savedEvaluations.find(e => e.id === id);
      if (!s) return;

      // reconstitue les deux champs de commentaires à partir de l'évaluation sauvegardée
      setRemarksPositive(s.remarksPositive ?? "");
      setRemarksImprovement(s.remarksImprovement ?? "");

      setLoadedEvaluation(s);
      isLoadingEvaluation.current = true;
      setAxes(s.axes);

      window.setTimeout(() => {
        setScores(s.scores);

        const restoredSubChecks: Record<string, Record<string, SubStatus>> = {};
        Object.keys(s.subChecks).forEach(axisId => {
          restoredSubChecks[axisId] = { ...s.subChecks[axisId] };
        });
        setSubChecks(restoredSubChecks);

        const restoredSubComments: Record<string, Record<string, string>> = {};
        Object.keys(s.subComments).forEach(axisId => {
          restoredSubComments[axisId] = { ...s.subComments[axisId] };
        });
        setSubComments(restoredSubComments);

        const allTouched: Record<string, boolean> = {};
        s.axes.forEach(a => {
          allTouched[a.id] = true;
        });
        setTouched(allTouched);

        setSignatureImage(null);
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        setStudentData(prev => ({
          ...prev,
          civilite: s.student.civilite || "",
          nom: s.student.nom,
          prenom: s.student.prenom,
          evaluatorNom: s.examiner.nom,
          evaluatorPrenom: s.examiner.prenom,
          date: s.date,
          ue: s.ue,
          promotion: s.promotion || "",
        }));
        setLoadedStudentKey(`${s.student.nom}||${s.student.prenom}`);
        setDrawPersisted(s.drawPersisted);

        const created = new Date(s.createdAt || `${s.date}T00:00:00`);
        setExportDateTime({ date: formatDate(created), time: formatTime(created) });

        window.setTimeout(() => {
          isLoadingEvaluation.current = false;
        }, 200);
      }, 50);
    },
    [savedEvaluations, setAxes, setDrawPersisted],
  );

  const draw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    let clientX = 0;
    let clientY = 0;

    if ("touches" in e && e.touches[0]) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else if ("clientX" in e) {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const x = clientX - rect.left;
    const y = clientY - rect.top;

    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#000";

    if (e.type === "mousedown" || e.type === "touchstart") {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!signatureReady) return;
    isDrawing.current = true;
    draw(e);
  };

  const stopDrawing = () => {
    if (!isDrawing.current) return;

    isDrawing.current = false;
    if (canvasRef.current) setSignatureImage(canvasRef.current.toDataURL());
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureImage(null);
  };

  const doDraw = useCallback(() => {
    if (!drawEnabled) {
      window.alert("Le tirage au sort est désactivé.");
      return;
    }

    if (drawMode === "group") {
      const pools = drawGroups.filter(g => g.questions.length > 0);
      if (pools.length === 0) {
        window.alert("Aucun groupe avec des questions.");
        return;
      }

      const candidates = pools.map(group => {
        const signature = `G|${group.title}::${group.questions.join("||")}`;
        return { group, signature };
      });

      let filtered = candidates;
      if (lastDrawSignatureRef.current) {
        const tmp = candidates.filter(c => c.signature !== lastDrawSignatureRef.current);
        if (tmp.length > 0) {
          filtered = tmp;
        }
      }

      const chosen = filtered[Math.floor(Math.random() * filtered.length)];
      const payload: DrawPersisted = { mode: "group", group: chosen.group };
      lastDrawSignatureRef.current = chosen.signature;

      setDrawResult(payload);
      setDrawPersisted(payload);
      setShowDrawModal(true);
      if (examDurationMinutes > 0) startExamTimer();
    } else {
      const list = drawSingles.filter(q => q.trim());
      if (list.length === 0) {
        window.alert("Aucune question unique disponible.");
        return;
      }

      const candidates = list.map(q => {
        const signature = `S|${q}`;
        return { question: q, signature };
      });

      let filtered = candidates;
      if (lastDrawSignatureRef.current) {
        const tmp = candidates.filter(c => c.signature !== lastDrawSignatureRef.current);
        if (tmp.length > 0) {
          filtered = tmp;
        }
      }

      const chosen = filtered[Math.floor(Math.random() * filtered.length)];
      const payload: DrawPersisted = { mode: "single", question: chosen.question };
      lastDrawSignatureRef.current = chosen.signature;

      setDrawResult(payload);
      setDrawPersisted(payload);
      setShowDrawModal(true);
      if (examDurationMinutes > 0) startExamTimer();
    }
  }, [
    drawEnabled,
    drawMode,
    drawGroups,
    drawSingles,
    setDrawPersisted,
    examDurationMinutes,
    startExamTimer,
  ]);

  // QuickNotes functionality removed as per requirements


  const handleExitAdmin = useCallback(() => {
    const needStudents =
      !studentListValidated &&
      (studentList.length > 0 || bulkStudentsText.trim().length > 0);

    const needQuestions =
      drawEnabled &&
      !drawListValidated &&
      ((
        drawMode === "group" &&
        (bulkGroupsText.trim().length > 0 || drawGroups.length > 0)
      ) ||
        (drawMode === "single" &&
          (bulkSinglesText.trim().length > 0 || drawSingles.length > 0)));

    const needDuration = examDurationMinutes <= 0;

    if (needStudents || needQuestions || needDuration) {
      setPreExitNeeds({ students: needStudents, questions: needQuestions, duration: needDuration });
      setShowPreExitModal(true);
    } else {
      setIsCoordinator(false);
    }
  }, [
    studentListValidated,
    studentList,
    bulkStudentsText,
    drawEnabled,
    drawListValidated,
    drawMode,
    bulkGroupsText,
    drawGroups,
    bulkSinglesText,
    drawSingles,
    examDurationMinutes,
    setPreExitNeeds,
    setShowPreExitModal,
    setIsCoordinator,
  ]);

  const validateCoordCode = () => {
    if (coordCode.trim().toLowerCase() === "p") {
      setIsCoordinator(true);
      setShowCoordModal(false);
      setCoordError("");
      setCoordCode("");
    } else {
      setCoordError("Code incorrect");
    }
  };

  const handleStudentChange = (value: string) => {
    const hasUnsavedData = someAxesTouched || hasAnyComment;

    if (hasSelectedStudent && hasUnsavedData) {
      const ok = window.confirm(
        "Attention : vous avez des données non sauvegardées pour l'étudiant actuel. " +
          "Voulez-vous vraiment changer d'étudiant ? Les données non validées seront perdues.",
      );
      if (!ok) return;
      resetEvaluationForm();
    }

    setLoadedStudentKey(null);
    setLoadedEvaluation(null);
    if (!value) {
      setStudentData(prev => ({ ...prev, civilite: "", nom: "", prenom: "" }));
      setDrawPersisted(null);
    } else {
      const [nom, prenom] = value.split("||");
      const found = studentList.find(s => s.nom === nom && s.prenom === prenom);
      setStudentData(prev => ({
        ...prev,
        civilite: found?.civilite || "",
        nom,
        prenom,
      }));
    }
  };

  const stats = useEvaluationStats(savedEvaluations);

  const selectedStudentValue =
    loadedStudentKey ??
    (studentData.nom || studentData.prenom ? `${studentData.nom}||${studentData.prenom}` : "");

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-800">
      <Toast isVisible={showToast} message={toastMessage} />

      <StickyHeader
        isCoordinator={isCoordinator}
        hasSelectedStudent={hasSelectedStudent}
        studentData={studentData}
        studentsEvaluatedCount={studentsEvaluatedCount}
        totalStudentsCount={totalStudentsCount}
        drawEnabled={drawEnabled}
        drawPersisted={drawPersisted}
        onDrawQuestion={doDraw}
        onResetEvaluation={resetEvaluationForm}
        examDurationMinutes={examDurationMinutes}
        elapsedMs={elapsedMs}
        remainingMs={remainingMs}
        isOvertime={isOvertime}
        isTimerRunning={isRunning}
        onStartTimer={startExamTimer}
      />

      <div className="p-2 md:p-6">
        <div
          id="export-area"
          className="mx-auto max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl print:shadow-none"
        >
          <div className="border-b-4 border-emerald-300 bg-emerald-100 p-4 text-slate-800 md:p-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between">
              <div className="mb-3 text-center md:mb-0 md:text-left">
                                <div className="flex items-center justify-center gap-3 md:justify-start">
                  <h1 className="text-2xl font-black tracking-tighter">
                    IFSO VICHY CLERMONT-FERRAND
                  </h1>
                </div>
                <div className="text-2xl font-black uppercase tracking-tighter">
                  grille d'évaluation pratique
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                {!isCoordinator && (
                  <button
                    type="button"
                    onClick={() => setShowCoordModal(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-[10px] font-bold uppercase text-white hover:bg-emerald-700"
                  >
                    <Settings size={14} /> Accès administrateur
                  </button>
                )}

                <div className="hidden flex-col items-end gap-1.5 md:flex">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wide border-emerald-400 bg-emerald-200 text-emerald-900"
                    >
                      {isCoordinator ? "Mode administrateur" : "Mode évaluateur"}
                    </span>

                    <button
                      type="button"
                      onClick={() => setShowHelp(true)}
                      className="flex items-center gap-2 rounded-lg bg-emerald-700/10 px-3 py-2 text-xs font-bold uppercase hover:bg-emerald-700/20"
                    >
                      <HelpCircle size={16} /> Aide
                    </button>
                  </div>

                  {isCoordinator && (
                    <>
                      <button
                        type="button"
                        onClick={handleExitAdmin}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[10px] font-bold uppercase text-white hover:bg-emerald-700"
                      >
                        Quitter le mode administrateur
                      </button>

                      <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 rounded-lg bg-emerald-700/10 px-3 py-2 shadow-sm">
                        <select
                          value={selectedSavedId}
                          onChange={e => setSelectedSavedId(e.target.value)}
                          className="min-w-[220px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                        >
                          <option value="">— Évaluations enregistrées —</option>
                          {savedEvaluations
                            .slice()
                            .sort((a, b) =>
                              `${a.student.nom}`.localeCompare(`${b.student.nom}`, "fr"),
                            )
                            .map(ev => (
                              <option key={ev.id} value={ev.id}>
                                {formatEvaluationLabel(ev)}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => selectedSavedId && loadSavedEvaluation(selectedSavedId)}
                          disabled={!selectedSavedId}
                          className={`rounded px-2 py-1 text-[10px] font-bold ${
                            !selectedSavedId
                              ? "cursor-not-allowed bg-slate-200 text-slate-500 opacity-60"
                              : "bg-emerald-600 text-white hover:bg-emerald-700"
                          }`}
                        >
                          Charger
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedSavedId) return;
                            const found =
                              savedEvaluations.find(e => e.id === selectedSavedId) || null;
                            if (!found) return;
                            setEvaluationToDelete(found);
                            setShowDeleteModal(true);
                          }}
                          disabled={!selectedSavedId}
                          className={`rounded px-2 py-1 text-[10px] font-bold ${
                            !selectedSavedId
                              ? "cursor-not-allowed bg-slate-200 text-slate-500 opacity-60"
                              : "bg-red-600 text-white hover:bg-red-700"
                          }`}
                        >
                          Supprimer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (savedEvaluations.length === 0) {
                              window.alert("Aucune évaluation terminée à exporter.");
                              return;
                            }

                            const html = buildEvaluationsHtml(savedEvaluations);
                            const blob = new Blob([html], {
                              type: "text/html;charset=utf-8",
                            });
                            const url = URL.createObjectURL(blob);
                            window.open(url, "_blank");

                            const link = document.createElement("a");
                            link.href = url;
                            link.download = `evaluations-${new Date()
                              .toISOString()
                              .replace(/[:.]/g, "-")}.html`;
                            document.body.appendChild(link);
                            link.click();
                            link.remove();

                            window.setTimeout(() => {
                              URL.revokeObjectURL(url);
                            }, 1000);
                          }}
                          className="rounded bg-blue-600 px-2 py-1 text-[10px] font-bold uppercase text-white"
                        >
                          Export HTML
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDashboard(true)}
                          className="rounded bg-purple-600 px-2 py-1 text-[10px] font-bold text-white"
                        >
                          Tableau de bord
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {!isCoordinator && allStudentsEvaluated && !loadedStudentKey ? (
            <div className="p-8 text-center">
              <div className="mb-4 text-6xl">🎉</div>
              <h2 className="mb-2 text-2xl font-black text-emerald-700">ÉPREUVE TERMINÉE</h2>
              <p className="mb-6 text-slate-600">Tous les étudiants ont été évalués.</p>

              <div className="mb-6 inline-block rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <span className="text-lg font-bold text-emerald-800">
                  {savedEvaluations.length} évaluations enregistrées
                </span>
              </div>

              <div className="mx-auto max-w-md rounded-xl border bg-slate-50 p-4">
                <label className="mb-2 block text-xs font-black uppercase text-slate-500">
                  Modifier une évaluation
                </label>
                <div className="flex gap-2">
                  <select
                    className="flex-1 rounded border px-2 py-1 text-sm"
                    value={selectedSavedId}
                    onChange={e => setSelectedSavedId(e.target.value)}
                  >
                    <option value="">— Sélectionner —</option>
                    {savedEvaluations.map(ev => (
                      <option key={ev.id} value={ev.id}>
                        {formatEvaluationLabel(ev, { showNote: false })}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => selectedSavedId && loadSavedEvaluation(selectedSavedId)}
                    disabled={!selectedSavedId}
                    className={`rounded px-3 py-1 text-xs font-bold ${
                      !selectedSavedId
                        ? "bg-slate-200 text-slate-500"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                  >
                    Charger
                  </button>
                </div>
              </div>

              <p className="mt-4 text-xs text-slate-500">
                Pour exporter, passez en mode administrateur.
              </p>
            </div>
          ) : (
            <>
              {isCoordinator && (
                <AdminPanel
                  studentsSectionRef={studentsSectionRef}
                  questionsSectionRef={questionsSectionRef}
                  studentList={studentList}
                  setStudentList={setStudentList}
                  studentListValidated={studentListValidated}
                  setStudentListValidated={setStudentListValidated}
                  bulkStudentsText={bulkStudentsText}
                  setBulkStudentsText={setBulkStudentsText}
                  savedEvaluations={savedEvaluations}
                  drawEnabled={drawEnabled}
                  setDrawEnabled={setDrawEnabled}
                  drawMode={drawMode}
                  setDrawMode={setDrawMode}
                  bulkSinglesText={bulkSinglesText}
                  setBulkSinglesText={setBulkSinglesText}
                  bulkGroupsText={bulkGroupsText}
                  setBulkGroupsText={setBulkGroupsText}
                  drawSingles={drawSingles}
                  setDrawSingles={setDrawSingles}
                  drawGroups={drawGroups}
                  setDrawGroups={setDrawGroups}
                  drawListValidated={drawListValidated}
                  setDrawListValidated={setDrawListValidated}
                  defaultExaminer={defaultExaminer}
                  setDefaultExaminer={setDefaultExaminer}
                  studentData={studentData}
                  setStudentData={setStudentData}
                  examDurationMinutes={examDurationMinutes}
                  setExamDurationMinutes={setExamDurationMinutes}
                  axes={axes}
                  setAxes={setAxes}
                  axesMaxSum={axesMaxSum}
                  setScores={setScores}
                  questionsCount={questionsCount}
                />
              )}

              <div className="border-b border-slate-100 bg-slate-50/80 px-6 pt-4 pb-2">
                <ol className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
                  {[
                    {
                      id: 1,
                      label: "Formateur évaluateur",
                      done: Boolean(studentData.evaluatorNom || studentData.evaluatorPrenom),
                    },
                    { id: 2, label: "Étudiant & UE", done: hasSelectedStudent },
                    { id: 3, label: "Évaluation", done: someAxesTouched },
                    { id: 4, label: "Commentaires", done: commentsReady },
                    { id: 5, label: "Signature", done: Boolean(signatureImage) },
                  ].map(step => (
                    <li key={step.id} className="flex items-center gap-1">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                          step.done
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-slate-300 bg-white text-slate-500"
                        }`}
                      >
                        {step.id}
                      </span>
                      <span className={step.done ? "text-slate-700" : "text-slate-400"}>
                        {step.label}
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    {touchedCount === axes.length ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                    ) : touchedCount > 0 ? (
                      <AlertTriangle className="h-3 w-3 text-amber-500" />
                    ) : (
                      <XCircle className="h-3 w-3 text-slate-400" />
                    )}
                    <span>
                      Axes ajustés : {touchedCount}/{axes.length}
                    </span>
                  </span>

                  {totalSubItems > 0 && (
                    <span className="inline-flex items-center gap-1">
                      {completedSubItems === totalSubItems ? (
                        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      ) : completedSubItems > 0 ? (
                        <AlertTriangle className="h-3 w-3 text-amber-500" />
                      ) : (
                        <XCircle className="h-3 w-3 text-slate-400" />
                      )}
                      <span>
                        Sous-items renseignés : {completedSubItems}/{totalSubItems}
                      </span>
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1">
                    {commentsReady ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="h-3 w-3 text-amber-500" />
                    )}
                    <span>
                      Commentaires : {commentsReady ? "renseignés" : "à compléter"}
                    </span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-0 lg:grid-cols-12">
                <div className="border-r border-slate-100 bg-slate-50/50 p-6 lg:col-span-5">
                  <div ref={step1Ref}>
                    <ExaminerStep
                      evaluatorFullName={`${studentData.evaluatorNom} ${studentData.evaluatorPrenom}`.trim()}
                      isCoordinator={isCoordinator}
                      total20={total20}
                    />
                  </div>
                </div>

                <div className="p-6 lg:col-span-7">
                  <div ref={step2Ref}>
                    <StudentStep
                      selectedStudentValue={selectedStudentValue}
                      onStudentChange={handleStudentChange}
                      studentData={studentData}
                      onDateChange={v => setStudentData(prev => ({ ...prev, date: v }))}
                      studentList={studentList}
                      loadedStudentKey={loadedStudentKey}
                      savedEvaluations={savedEvaluations}
                    />
                  </div>
                </div>
              </div>

              <div ref={step3Ref} className="p-6">
                {loadedStudentKey && (
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <div>
                      <div className="text-xs font-extrabold uppercase text-amber-900">
                        Évaluation chargée
                      </div>
                      <div className="text-sm font-semibold">
                        {studentData.civilite ? `${studentData.civilite} ` : ""}
                        {studentData.nom} {studentData.prenom}
                      </div>
                    </div>

                    <span className="rounded-full border border-amber-200 bg-white px-2 py-1 text-[10px] font-bold uppercase text-amber-800">
                      Modification
                    </span>
                  </div>
                )}

                <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold uppercase text-slate-500">
                  <Target size={16} /> Étape 3 — Évaluation
                  <ContextHelp
                    title="Aide radar"
                    lines={[
                      "Cliquez près d'un axe puis faites glisser pour ajuster la note.",
                      "Tous les axes doivent être modifiés au moins une fois pour permettre la signature.",
                    ]}
                  />
                </h3>

                {drawEnabled && drawPersisted && (
                  <div className="mb-3 rounded-lg border border-indigo-300 bg-indigo-50 p-4 text-indigo-900">
                    {drawPersisted.mode === "group" ? (
                      <>
                        <div className="mb-2 font-extrabold uppercase">
                          {drawPersisted.group.title}
                        </div>
                        <ul className="ml-6 list-disc">
                          {drawPersisted.group.questions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <div className="font-extrabold">{drawPersisted.question}</div>
                    )}
                  </div>
                )}

                <RadarChart
                  axes={axes}
                  scores={scores}
                  setScores={setScores}
                  setTouched={setTouched}
                  touched={touched}
                  isCoordinator={isCoordinator}
                  axesMaxSum={axesMaxSum}
                />

                <h3 className="mt-6 mb-2 flex items-center gap-2 text-sm font-extrabold uppercase text-slate-500">
                  <PenTool size={16} /> Détails
                  <ContextHelp
                    title="Aide sous-items"
                    lines={[
                      "Choisissez un statut pour chaque sous-item : acquis, en cours ou non acquis.",
                      "Pour 'En cours' ou 'Non acquis', un commentaire est obligatoire.",
                    ]}
                  />
                </h3>

                <EvaluationDetails
                  axes={axes}
                  isCoordinator={isCoordinator}
                  scores={scores}
                  subChecks={subChecks}
                  subComments={subComments}
                  setSubChecks={setSubChecks}
                  setSubComments={setSubComments}
                />

                <div ref={step4Ref} className="mt-4 border-t border-slate-100 pt-4">
                  <RemarksStep
                    positive={remarksPositive}
                    improvement={remarksImprovement}
                    onChangePositive={setRemarksPositive}
                    onChangeImprovement={setRemarksImprovement}
                  />
                </div>

                <div ref={signatureSectionRef} className="mt-4">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold uppercase text-slate-500">
                    <PenLine size={16} /> Étape 5 — Signature
                    <ContextHelp
                      title="Aide signature"
                      lines={[
                        "Vous ne pouvez signer qu'une fois l'évaluation, les sous-items et les remarques complétés.",
                        "Signez dans le cadre blanc avec la souris ou le doigt.",
                      ]}
                    />
                  </h3>

                  {isCoordinator && loadedEvaluation?.evaluationDurationMs != null && (
                    <div className="mb-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                      Temps d'épreuve (du début du chrono à la validation) :
                      <span className="ml-1 font-semibold text-slate-800">
                        {formatDurationMs(loadedEvaluation.evaluationDurationMs)}
                      </span>
                    </div>
                  )}

                  <SignatureStep
                    isCoordinator={isCoordinator}
                    loadedEvaluationSignatureImage={loadedEvaluation?.signatureImage ?? null}
                    signatureReady={signatureReady}
                    hasSelectedStudent={hasSelectedStudent}
                    allAxesTouched={allAxesTouched}
                    allSubItemsSelected={allSubItemsSelected}
                    commentsReady={commentsReady}
                    axes={axes}
                    touched={touched}
                    canvasRef={canvasRef}
                    onClearSignature={clearSignature}
                    onStartDrawing={startDrawing}
                    onDraw={draw}
                    onStopDrawing={stopDrawing}
                  />
                </div>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 bg-slate-50 p-6 print:hidden">
            {!isCoordinator && !allStudentsEvaluated && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedSavedId}
                  onChange={e => setSelectedSavedId(e.target.value)}
                  className="min-w-[260px] rounded border px-2 py-1 text-sm"
                >
                  <option value="">— Évaluations enregistrées —</option>
                  {savedEvaluations.map(ev => (
                    <option key={ev.id} value={ev.id}>
                      {formatEvaluationLabel(ev, { showNote: isCoordinator })}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedSavedId) {
                      loadSavedEvaluation(selectedSavedId);
                      window.alert("Évaluation chargée pour modification.");
                    }
                  }}
                  disabled={!selectedSavedId}
                  className={`rounded px-3 py-1 text-xs font-bold ${
                    !selectedSavedId
                      ? "cursor-not-allowed bg-slate-200 text-slate-500 opacity-60"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  Charger
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal isOpen={showHelp} onClose={() => setShowHelp(false)} title="Aide">
        <ol className="ml-5 list-decimal space-y-2 text-sm">
          <li>Sélectionnez un étudiant</li>
          <li>Ajustez les notes sur le radar</li>
          <li>Complétez les sous-items</li>
          <li>Rédigez les commentaires (points positifs et axes d'amélioration)</li>
          <li>Signez pour valider</li>
        </ol>
      </Modal>

      <Modal
        isOpen={showCoordModal}
        onClose={() => {
          setShowCoordModal(false);
          setCoordCode("");
          setCoordError("");
        }}
        title="Accès administrateur"
        showCloseButton={false}
      >
        <input
          type="password"
          value={coordCode}
          onChange={e => setCoordCode(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") validateCoordCode();
          }}
          className="mb-3 w-full border-b-4 border-slate-200 py-3 text-center text-2xl font-black tracking-[0.4rem] outline-none focus:border-amber-500"
          autoFocus
        />
        {coordError && (
          <p className="mb-3 text-xs font-bold text-red-600">{coordError}</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setShowCoordModal(false);
              setCoordCode("");
              setCoordError("");
            }}
            className="rounded-2xl py-3 font-bold text-slate-400 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={validateCoordCode}
            className="rounded-2xl bg-amber-600 py-3 font-bold text-white"
          >
            Valider
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={showDrawModal}
        onClose={() => setShowDrawModal(false)}
        title="Tirage au sort"
      >
        {drawResult?.mode === "group" ? (
          <>
            <p className="mb-2 font-semibold">{drawResult.group.title}</p>
            <ul className="ml-5 list-disc">
              {drawResult.group.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            <span className="font-semibold">Question:</span> {drawResult?.question}
          </p>
        )}
      </Modal>

      <Modal
        isOpen={showFinishModal}
        onClose={() => setShowFinishModal(false)}
        title="Valider l'évaluation ?"
        showCloseButton={false}
      >
        <p className="text-sm text-slate-600">Valider l'évaluation pour :</p>
        <p className="mt-2 text-lg font-extrabold">
          {studentData.civilite ? `${studentData.civilite} ` : ""}
          {studentData.nom} {studentData.prenom}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowFinishModal(false)}
            className="rounded-xl bg-slate-200 py-2 font-bold text-slate-700"
          >
            Non
          </button>
          <button
            type="button"
            onClick={() => {
              saveCurrentEvaluation();
              resetEvaluationForm();
              setStudentData(prev => ({ ...prev, nom: "", prenom: "" }));
              setLoadedStudentKey(null);
              setLoadedEvaluation(null);
            }}
            className="rounded-xl bg-emerald-600 py-2 font-bold text-white"
          >
            Oui, valider
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={showPreExitModal}
        onClose={() => setShowPreExitModal(false)}
        title="Listes non validées"
      >
        <p className="mb-2 text-sm text-slate-600">
          Vous avez saisi des éléments non validés. Avant de quitter le mode administrateur,
          merci de vérifier et de valider les listes suivantes :
        </p>
        <ul className="ml-6 list-disc space-y-1 text-sm">
          {preExitNeeds.students && (
            <li>
              Liste des étudiants (noms saisis mais non validés)
              <button
                type="button"
                onClick={() => {
                  setShowPreExitModal(false);
                  studentsSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
                className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800"
              >
                Aller
              </button>
            </li>
          )}
          {preExitNeeds.questions && (
            <li>
              Liste des questions (questions saisies mais non validées)
              <button
                type="button"
                onClick={() => {
                  setShowPreExitModal(false);
                  questionsSectionRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
                className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800"
              >
                Aller
              </button>
            </li>
          )}
          {preExitNeeds.duration && (
            <li>
              Durée de l'examen (champ "Durée examen (min)") non renseignée ou égale à 0
            </li>
          )}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Vous resterez en mode administrateur tant que ces listes ne sont pas validées ou
          vidées et qu'une durée d'examen valide n'est pas définie.
        </p>
      </Modal>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setEvaluationToDelete(null);
        }}
        title="Supprimer l'évaluation ?"
        showCloseButton={false}
      >
        {evaluationToDelete && (
          <>
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="font-bold text-red-800">
                {evaluationToDelete.student.nom} {evaluationToDelete.student.prenom}
              </p>
              <p className="text-sm text-red-700">
                Note: {evaluationToDelete.total20.toFixed(1)}/20 — {evaluationToDelete.ue}
              </p>
            </div>
            <p className="text-sm font-bold text-red-600">
              Cette action est irréversible.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowDeleteModal(false);
                  setEvaluationToDelete(null);
                }}
                className="rounded-xl bg-slate-200 py-2 font-bold text-slate-700"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavedEvaluations(prev =>
                    prev.filter(e => e.id !== evaluationToDelete.id),
                  );
                  setSelectedSavedId("");
                  setShowDeleteModal(false);
                  setEvaluationToDelete(null);
                  showToastMessage("Évaluation supprimée");
                }}
                className="rounded-xl bg-red-600 py-2 font-bold text-white"
              >
                Supprimer
              </button>
            </div>
          </>
        )}
      </Modal>

      <DashboardModal
        open={showDashboard && !!stats}
        onClose={() => setShowDashboard(false)}
        stats={stats}
        savedEvaluations={savedEvaluations}
      />

      <style
        dangerouslySetInnerHTML={{
          __html:
            "@media print { body { background: white !important; } .print\\:hidden { display: none !important; } }",
        }}
      />
    </div>
  );
}
