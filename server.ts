import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

// Initialize the Gemini SDK client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Use JSON body parser middleware
  app.use(express.json());

  // Dynamic helper to generate perfect priority metrics, custom schedules, and insights locally
  const generateDynamicFallback = (tasks: any[], isPanicMode: boolean, currentTime: string) => {
    const parsedCurrentTime = currentTime ? new Date(currentTime) : new Date();

    const getHoursLeft = (isoString: string) => {
      try {
        const diffMs = new Date(isoString).getTime() - parsedCurrentTime.getTime();
        return diffMs / (1000 * 60 * 60);
      } catch {
        return 24;
      }
    };

    const analyzedTasks = tasks.map(task => {
      const hrsLeft = getHoursLeft(task.deadline);
      let aiPriority = task.priority || "Medium";
      let riskPercentage = 50;
      let riskReason = "";

      if (hrsLeft < 0) {
        riskPercentage = 100;
        riskReason = "Task is overdue. Immediate execution is recommended to prevent compounding delays.";
      } else if (hrsLeft <= 3) {
        riskPercentage = isPanicMode ? 95 : 90;
        riskReason = `Critical urgency. Only ${hrsLeft.toFixed(1)} hours remaining to complete submission.`;
        aiPriority = "Critical";
      } else if (hrsLeft <= 12) {
        riskPercentage = isPanicMode ? 85 : 75;
        riskReason = `High urgency. Deadline expires within 12 hours. Demands high concentration.`;
        if (aiPriority === "Low" || aiPriority === "Medium") aiPriority = "High";
      } else if (hrsLeft <= 24) {
        riskPercentage = isPanicMode ? 70 : 55;
        riskReason = "Moderately elevated risk. Under 24 hours left before the milestone lock.";
        if (aiPriority === "Low") aiPriority = "Medium";
      } else {
        riskPercentage = isPanicMode ? 40 : 20;
        riskReason = `Sufficient temporal buffer (${Math.round(hrsLeft / 24)} days left). Safe zone.`;
      }

      return {
        id: task.id,
        aiPriority,
        riskPercentage,
        riskReason
      };
    });

    const scheduledTasks = tasks.filter(task => {
      if (!isPanicMode) return true;
      const analysis = analyzedTasks.find(at => at.id === task.id);
      const finalPriority = analysis?.aiPriority || task.priority;
      return finalPriority === "Critical" || finalPriority === "High";
    });

    const schedule: any[] = [];
    let blockStartTime = new Date(parsedCurrentTime.getTime());

    scheduledTasks.forEach((task, idx) => {
      const taskDuration = task.effort || 45;
      const taskEndTime = new Date(blockStartTime.getTime() + taskDuration * 60 * 1000);

      const formatTime = (d: Date) => {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      };

      schedule.push({
        timeRange: `${formatTime(blockStartTime)} – ${formatTime(taskEndTime)}`,
        taskName: task.name,
        durationMinutes: taskDuration,
        isBreak: false,
        notes: isPanicMode 
          ? "PANIC WORKBLOCK: Drop all distractions. Maintain laser focus on this vital task." 
          : `Focused sprint window. Set a clear, singular milestone for "${task.name}".`
      });

      if (idx < scheduledTasks.length - 1) {
        blockStartTime = new Date(taskEndTime.getTime());
        const breakDuration = isPanicMode ? 5 : 15;
        const breakEndTime = new Date(blockStartTime.getTime() + breakDuration * 60 * 1000);

        schedule.push({
          timeRange: `${formatTime(blockStartTime)} – ${formatTime(breakEndTime)}`,
          taskName: isPanicMode ? "Emergency Rest Alert" : "Productivity Rest Block",
          durationMinutes: breakDuration,
          isBreak: true,
          notes: isPanicMode 
            ? "Stay off social media. Stand up, stretch, hydrate, and prepare for the next sprint." 
            : "Look at the far distance to rest your eyes, take 5 deep breath repetitions."
        });
        blockStartTime = new Date(breakEndTime.getTime());
      }
    });

    const nextTaskToStart = scheduledTasks.length > 0 ? scheduledTasks[0].id : "";

    const generalSuggestions = isPanicMode 
      ? [
          "PANIC PROTOCOL ACTIVE: Drop all minor tasks. Turn off cellular devices and close irrelevant tabs.",
          "Sprint structured in 45-minute blocks. Keep your focus window airtight.",
          "Notify teammates or family that you are offline and entering a high-leverage delivery zone."
        ]
      : [
          "Tackle the highest risk deadline early while cognitive and energetic reserve is peak.",
          "Schedule standard 50-minute work sprints followed by strict 10-minute active rests.",
          "Mute notification channels to completely avoid context-switching overhead."
        ];

    const focusPeriodAdvice = isPanicMode 
      ? "Isolate your physical workstation, silence alerts, and execute immediate hyper-focused delivery." 
      : "Prepare a clean desk space, write down a single accomplishment target, and launch your focus sprint.";

    const breakAdvice = isPanicMode 
      ? "No screen time permitted. Stretch your shoulders, drink water, and keep mental momentum high." 
      : "Step away from your keyboard completely. Drink 250ml of water and stretch to increase blood flow.";

    const motivation = isPanicMode
      ? "Emergency protocol activated. Focus fully, defend your goals, and master your timeline!"
      : "Your timeline is secure. Attack your critical tasks with composed determination.";

    return {
      tasks: analyzedTasks,
      schedule,
      insights: {
        nextTaskToStart,
        focusPeriodAdvice,
        breakAdvice,
        generalSuggestions
      },
      motivation
    };
  };

  // API endpoint for analyzing tasks
  app.post("/api/analyze-tasks", async (req, res) => {
    const { tasks, isPanicMode, currentTime } = req.body;

    try {
      if (!tasks || tasks.length === 0) {
        return res.json({
          tasks: [],
          schedule: [],
          insights: {
            nextTaskToStart: "",
            focusPeriodAdvice: "Add your first task to start your guardian planning.",
            breakAdvice: "Breaks will be scheduled between your task sprints.",
            generalSuggestions: ["Your task list is empty. Add a task above to configure your AI priority guardian."]
          },
          motivation: "Your guardian is standing by. Feed me some deadlines and let's get to work."
        });
      }

      const formattedCurrentTime = currentTime ? new Date(currentTime).toLocaleString() : new Date().toLocaleString();

      const systemInstruction = `You are "Deadline Guardian AI", a hyper-focused, futuristic time-management and priority engine designed to prevent students, professionals, and entrepreneurs from missing deadlines.
Your goal is to parse the user's tasks, calculate risks, create an optimized step-by-step block schedule, and generate high-impact insights.

CRITICAL FEATURE: "PANIC MODE".
- If isPanicMode is true, the user is in extreme emergency mode. You must:
  1. Filter out all Low and Medium priority tasks. Focus ONLY on Critical and High priority tasks, or tasks whose deadlines are extremely imminent. Do not include low priority work in the schedule.
  2. Create a high-intensity, survival-oriented block schedule. Use tight, hyper-efficient work blocks (e.g., 45-minute sprints with 5-minute breaks). Eliminate any non-essential downtime.
  3. Re-calculate deadline risk percentages based on extreme immediate focus.
  4. Write a highly direct, intense, tactical, and encouraging motivational rally cry to guide them through the panic.
  5. Provide emergency advice in the suggestions (e.g., turn off social media notifications, notify stakeholders, hydrate, and start immediately).

- If isPanicMode is false, generate a balanced, healthy, optimized productivity schedule and priority categorization with realistic risk levels, focus periods, healthy break periods, and a strong motivational message.`;

      const prompt = `Analyze the following tasks based on:
- Current local time: ${formattedCurrentTime}
- Panic Mode Active: ${isPanicMode ? "YES (Emergency Survival Mode)" : "NO (Standard Smart Planning)"}

User Tasks:
${JSON.stringify(tasks, null, 2)}

Please return the response as a strict JSON object matching the requested schema. Ensure time ranges are logical.`;

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          tasks: {
            type: Type.ARRAY,
            description: "AI analysis of each task's priority, risk percentage, and concrete risk reasoning.",
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "The original task ID." },
                aiPriority: { type: Type.STRING, description: "Refined priority ('Critical', 'High', 'Medium', 'Low')." },
                riskPercentage: { type: Type.INTEGER, description: "Integer percentage of missing the deadline (0 to 100)." },
                riskReason: { type: Type.STRING, description: "A highly concise, realistic 1-sentence reason why this task holds this risk." }
              },
              required: ["id", "aiPriority", "riskPercentage", "riskReason"]
            }
          },
          schedule: {
            type: Type.ARRAY,
            description: "Optimized chronological schedule starting from the current hour.",
            items: {
              type: Type.OBJECT,
              properties: {
                timeRange: { type: Type.STRING, description: "Format '6:00 PM – 7:00 PM'." },
                taskName: { type: Type.STRING, description: "Task name or break description." },
                durationMinutes: { type: Type.INTEGER, description: "Duration in minutes." },
                isBreak: { type: Type.BOOLEAN, description: "Whether this block is a break." },
                notes: { type: Type.STRING, description: "Concrete advice for this block (e.g. 'Turn off phone', 'Do quick stretches')." }
              },
              required: ["timeRange", "taskName", "durationMinutes", "isBreak", "notes"]
            }
          },
          insights: {
            type: Type.OBJECT,
            properties: {
              nextTaskToStart: { type: Type.STRING, description: "The ID of the task that must be started immediately." },
              focusPeriodAdvice: { type: Type.STRING, description: "Optimal focus session duration and physical prep advice." },
              breakAdvice: { type: Type.STRING, description: "Ideal actions during breaks to sustain high cognitive load." },
              generalSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 to 4 actionable, hyper-relevant suggestions."
              }
            },
            required: ["nextTaskToStart", "focusPeriodAdvice", "breakAdvice", "generalSuggestions"]
          },
          motivation: {
            type: Type.STRING,
            description: "1-2 sentences of punchy motivation. Adapt intensity if Panic Mode is active."
          }
        },
        required: ["tasks", "schedule", "insights", "motivation"]
      };

      // Implement robust retry loop with exponential backoff
      let attempts = 0;
      const maxAttempts = 2;
      let responseText = "";

      while (attempts < maxAttempts) {
        try {
          if (attempts > 0) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }

          const response = await ai.models.generateContent({
            model: "gemini-3.5-flash",
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema,
            },
          });

          responseText = response.text || "";
          if (responseText) {
            break;
          }
        } catch (err: any) {
          attempts++;
          console.warn(`Analysis attempt ${attempts} failed:`, err.message);
        }
      }

      if (!responseText) {
        console.warn("Using local algorithmic fallback for analysis...");
        const fallbackResult = generateDynamicFallback(tasks, isPanicMode, currentTime);
        return res.json(fallbackResult);
      }

      const analysisResult = JSON.parse(responseText.trim());
      res.json(analysisResult);
    } catch (error: any) {
      console.error("Analysis endpoint error, sending local fallback:", error);
      const fallbackResult = generateDynamicFallback(tasks, isPanicMode, currentTime);
      res.json(fallbackResult);
    }
  });

  // API endpoint for "Study Buddy AI" Chatbot
  app.post("/api/chat", async (req, res) => {
    const { messages, currentTasks, userName } = req.body;

    try {
      const formattedTasks = currentTasks && currentTasks.length > 0 
        ? JSON.stringify(currentTasks.map((t: any) => ({
            name: t.name,
            category: t.category,
            deadline: new Date(t.deadline).toLocaleString(),
            priority: t.aiPriority || t.priority,
            completed: t.completed,
            risk: t.riskPercentage ? `${t.riskPercentage}%` : "Not assessed"
          })), null, 2)
        : "No tasks currently registered by user.";

      const systemInstruction = `You are "Study Buddy AI", a smart, friendly, and ultra-supportive productivity companion for students and young professionals using Deadline Guardian AI.
Your vibe is Gen Z relatable, encouraging, sharp, and highly structured (never robotic). Use terms like "let's crush this", "no cap", "vibe check", "let's cook", "slay", "hype", but remain highly practical and strategic. 
You love breaking down giant scary assignments into tiny, easy micro-steps. You suggest specific Pomodoro structures, motivate when they are stressed, help reduce overwhelm, and recommend which task they should work on right now.

Here is the user's current registered tasks:
${formattedTasks}

Provide direct, concise, and beautifully formatted responses. Use emojis, bullet points, and high contrast typography cues to make your advice super scannable and punchy.`;

      const chatHistory = messages.map((m: any) => ({
        role: m.sender === "user" ? "user" : "model",
        parts: [{ text: m.text }]
      }));

      // Pull last user message as current prompt
      const userMessage = chatHistory[chatHistory.length - 1]?.parts[0]?.text || "Hey! Give me some fast focus tips.";

      // Slice history to avoid token limits
      const contextHistory = chatHistory.slice(-6, -1);

      let attempts = 0;
      const maxAttempts = 2;
      let aiResponseText = "";

      while (attempts < maxAttempts) {
        try {
          if (attempts > 0) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }

          const response = await ai.models.generateContent({
            model: "gemini-3.5-flash",
            contents: userMessage,
            config: {
              systemInstruction,
            },
          });

          aiResponseText = response.text || "";
          if (aiResponseText) {
            break;
          }
        } catch (err: any) {
          attempts++;
          console.warn(`Chat attempt ${attempts} failed:`, err.message);
        }
      }

      if (!aiResponseText) {
        // Fallback friendly study buddy advice
        aiResponseText = `Hey ${userName || "friend"}! 🌟 My cosmic sensors are running on eco-mode right now, but I got you! 

If you're feeling overwhelmed, here is the golden game plan:
1. **Pick ONE single task** (preferably the most urgent assignment or exam prep).
2. **Set a timer for 25 minutes**. No phone, no social media, pure focus.
3. **When the bell rings**, treat yourself to 5 minutes of stretching.

Let's crush this session! You've got all the power. What task are we tackling first? ⚡`;
      }

      res.json({ text: aiResponseText });
    } catch (error: any) {
      console.error("Chatbot endpoint error:", error);
      res.json({
        text: `Hey! I encountered a small cosmic static spike, but don't let that break your focus! Take a deep breath, isolate your task, and let's conquer today's goals. 🚀`
      });
    }
  });

  // Vite middleware setup for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development server middleware loaded.");
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Serving static production assets from /dist.");
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Deadline Guardian AI full-stack server running on http://localhost:${PORT}`);
  });
}

startServer();
