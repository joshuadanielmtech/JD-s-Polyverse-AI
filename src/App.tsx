import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  Bot, 
  User, 
  Image as ImageIcon, 
  Mic, 
  Code, 
  Languages, 
  Heart, 
  BookOpen, 
  Rocket,
  Loader2,
  Paperclip,
  X,
  ChevronRight,
  Sparkles,
  FileText,
  Download,
  Ghost,
  Cat,
  Smile,
  Bird,
  Rabbit,
  Search,
  Trash2,
  History,
  Edit2,
  Check,
  Volume2,
  VolumeX,
  Menu
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { GoogleGenAI, Type, FunctionDeclaration, Modality } from "@google/genai";
import { jsPDF } from "jspdf";
import { cn } from './lib/utils';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  image?: string;
  generatedImage?: string;
  agent?: string;
  intent?: string;
  confidence?: number;
}

interface RecentChat {
  id: string;
  title: string;
  timestamp: string;
  icon: any;
  messages: Message[];
}

const AGENTS = [
  { id: 'teaching', name: 'Teaching Assistant', icon: BookOpen, color: 'text-blue-500', bg: 'bg-blue-50' },
  { id: 'wellness', name: 'Mental Wellness', icon: Heart, color: 'text-rose-500', bg: 'bg-rose-50' },
  { id: 'vision', name: 'Vision & Voice', icon: ImageIcon, color: 'text-amber-500', bg: 'bg-amber-50' },
  { id: 'image_gen', name: 'Image Creator', icon: Sparkles, color: 'text-orange-500', bg: 'bg-orange-50' },
  { id: 'coding', name: 'Coding & Debugging', icon: Code, color: 'text-emerald-500', bg: 'bg-emerald-50' },
  { id: 'multilingual', name: 'Multilingual', icon: Languages, color: 'text-purple-500', bg: 'bg-purple-50' },
  { id: 'general', name: 'General', icon: Sparkles, color: 'text-gray-500', bg: 'bg-gray-50' },
];

const SYSTEM_INSTRUCTION = `You are PolyVerse AI, an advanced multi-agent assistant. 

FORMATTING RULES:
- ALWAYS use bullet points, numbered lists, or short, concise sentences.
- ALWAYS include clear gaps (whitespace) between different points or sections.
- NEVER provide long paragraph-style answers unless the user explicitly requests a "detailed paragraph" or "essay".
- Use bold text for key terms to improve scannability.
- If the user asks to "generate a PDF", "create a document", or "export this", use the 'generate_pdf' tool.

INTENT CLASSIFICATION:
For every user input, you MUST classify the intent into one of these categories:
- teaching: Academic support, RAG-style explanations, syllabus help.
- wellness: Mental health, emotional support, sentiment analysis.
- vision: Analyzing images, OCR, diagrams, or voice-related queries.
- image_gen: When the user explicitly asks to generate, create, draw, or make an image/picture.
- coding: Programming, debugging, technical optimization.
- multilingual: Indian languages, code-switching, translation.
- general: General conversation or greetings.

Return your response in JSON format with 'text', 'intent', and 'confidence' fields.
The 'text' field should contain your helpful response in Markdown format according to the formatting rules above.`;

const USER_NAME = "Joshua Daniel";
const APP_NAME = "PolyVerse AI";
const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase();

export default function App() {
  const [sessions, setSessions] = useState<RecentChat[]>(() => {
    const saved = localStorage.getItem('polyverse_sessions');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Map icon names back to Lucide components if needed, but for now we'll just use a default or store the name
        return parsed.map((s: any) => ({
          ...s,
          icon: s.iconName === 'Rocket' ? Rocket : s.iconName === 'Heart' ? Heart : s.iconName === 'Code' ? Code : Sparkles
        }));
      } catch (e) {
        console.error("Failed to parse sessions", e);
      }
    }
    return [
      { 
        id: 'default', 
        title: 'New Chat', 
        timestamp: new Intl.DateTimeFormat('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true
        }).format(new Date()), 
        icon: Sparkles,
        messages: [
          {
            id: '1',
            role: 'assistant',
            content: "Hello! I am **PolyVerse AI**, your advanced multi-agent assistant. How can I help you today? I can assist with academics, mental wellness, coding, or multilingual communication.",
            agent: 'general',
            confidence: 1.0
          }
        ]
      }
    ];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(sessions[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [isSpeaking, setIsSpeaking] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [activeAgent, setActiveAgent] = useState<string>('general');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  const inputRef = useRef('');
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const recognitionRef = useRef<any>(null);
  const handleSendRef = useRef<() => Promise<void>>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const formatTimestamp = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(date);
  };
  
  const currentSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
  const messages = currentSession.messages;

  useEffect(() => {
    stopTTS();
  }, [activeSessionId]);

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false; // Stop after one phrase
      recognitionRef.current.interimResults = true;

      recognitionRef.current.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((result: any) => result[0])
          .map((result: any) => result.transcript)
          .join('');
        setInput(transcript);
      };

      recognitionRef.current.onend = () => {
        setIsRecording(false);
        // Auto-send if there's input and it was a voice session
        if (inputRef.current.trim() && handleSendRef.current) {
          handleSendRef.current();
        }
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        setIsRecording(false);
      };
    }
  }, []);

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in your browser.");
      return;
    }

    if (isRecording) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch (e) {
        console.error("Failed to start recording", e);
      }
    }
  };

  const setMessages = (newMessages: Message[] | ((prev: Message[]) => Message[])) => {
    setSessions(prev => {
      const updated = prev.map(s => {
        if (s.id === activeSessionId) {
          const nextMessages = typeof newMessages === 'function' ? newMessages(s.messages) : newMessages;
          
          // Update title based on first user message if it's still "New Chat"
          let newTitle = s.title;
          if (s.title === 'New Chat') {
            const firstUserMsg = nextMessages.find(m => m.role === 'user');
            if (firstUserMsg) {
              const words = firstUserMsg.content.trim().split(/\s+/);
              newTitle = words.slice(0, 5).join(' ');
              if (newTitle.length > 25) {
                newTitle = newTitle.slice(0, 25) + '...';
              } else if (words.length > 5) {
                newTitle += '...';
              }
            }
          }

          return { ...s, messages: nextMessages, title: newTitle, timestamp: formatTimestamp(new Date()) };
        }
        return s;
      });
      localStorage.setItem('polyverse_sessions', JSON.stringify(updated.map(s => ({
        ...s,
        iconName: s.icon === Rocket ? 'Rocket' : s.icon === Heart ? 'Heart' : s.icon === Code ? 'Code' : 'Sparkles'
      }))));
      return updated;
    });
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const downloadMessageAsPDF = (message: Message) => {
    const doc = new jsPDF();
    const margin = 10;
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - (margin * 2);
    
    doc.setFontSize(16);
    doc.text("PolyVerse AI - Generated Document", margin, 20);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, margin, 30);
    doc.text(`Agent: ${message.agent || 'General'}`, margin, 35);
    
    doc.setDrawColor(200);
    doc.line(margin, 40, pageWidth - margin, 40);
    
    doc.setFontSize(12);
    doc.setTextColor(0);
    
    // Simple text wrapping
    const splitText = doc.splitTextToSize(message.content, contentWidth);
    doc.text(splitText, margin, 50);
    
    doc.save(`polyverse-doc-${Date.now()}.pdf`);
  };

  const downloadFullChatAsPDF = () => {
    const doc = new jsPDF();
    const margin = 10;
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - (margin * 2);
    let yPos = 20;

    doc.setFontSize(18);
    doc.text("PolyVerse AI - Chat Transcript", margin, yPos);
    yPos += 10;

    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Exported on: ${new Date().toLocaleString()}`, margin, yPos);
    yPos += 10;

    doc.setDrawColor(200);
    doc.line(margin, yPos, pageWidth - margin, yPos);
    yPos += 10;

    messages.forEach((msg) => {
      doc.setFontSize(10);
      doc.setTextColor(msg.role === 'user' ? 0 : 50, 50, 150);
      doc.text(msg.role.toUpperCase(), margin, yPos);
      yPos += 5;

      doc.setFontSize(11);
      doc.setTextColor(0);
      const splitText = doc.splitTextToSize(msg.content, contentWidth);
      
      // Check for page overflow
      if (yPos + (splitText.length * 7) > doc.internal.pageSize.getHeight() - margin) {
        doc.addPage();
        yPos = 20;
      }
      
      doc.text(splitText, margin, yPos);
      yPos += (splitText.length * 7) + 10;
    });

    doc.save(`polyverse-chat-${Date.now()}.pdf`);
  };

  const generatePDFFromContent = (content: string, filename: string = 'polyverse-generated.pdf') => {
    const doc = new jsPDF();
    const margin = 10;
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - (margin * 2);
    
    doc.setFontSize(16);
    doc.text("PolyVerse AI - Generated Document", margin, 20);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, margin, 30);
    
    doc.setDrawColor(200);
    doc.line(margin, 40, pageWidth - margin, 40);
    
    doc.setFontSize(12);
    doc.setTextColor(0);
    
    const splitText = doc.splitTextToSize(content, contentWidth);
    doc.text(splitText, margin, 50);
    
    doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
  };

  const handleSend = async () => {
    if (!input.trim() && !selectedImage) return;

    if (isRecording) {
      toggleRecording();
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      image: selectedImage || undefined
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setSelectedImage(null);
    setIsLoading(true);

    try {
      let data;
      
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error("Gemini API key not found in environment.");

      const ai = new GoogleGenAI({ apiKey });
      
      // Filter history for Gemini
      const filteredHistory = messages.filter((m, i) => {
        if (i === 0 && m.role === 'assistant') return false;
        return true;
      });

      const contents = [
        ...filteredHistory.map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        })),
        {
          role: "user",
          parts: [
            ...(userMessage.image ? [{ inlineData: { data: userMessage.image.split(',')[1], mimeType: "image/jpeg" } }] : []),
            { text: userMessage.content }
          ]
        }
      ];

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: contents as any,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              intent: { type: Type.STRING },
              confidence: { type: Type.NUMBER }
            },
            required: ["text", "intent"]
          },
          systemInstruction: SYSTEM_INSTRUCTION,
          tools: [{
            functionDeclarations: [{
              name: "generate_pdf",
              description: "Generate a PDF file with the provided content. Use this when the user asks to create, generate, or export a PDF document.",
              parameters: {
                type: Type.OBJECT,
                properties: {
                  content: {
                    type: Type.STRING,
                    description: "The text content to be included in the PDF."
                  },
                  filename: {
                    type: Type.STRING,
                    description: "The name of the PDF file (optional)."
                  }
                },
                required: ["content"]
              }
            }]
          }]
        }
      });

      // Handle Function Calls
      if (response.functionCalls) {
        for (const call of response.functionCalls) {
          if (call.name === 'generate_pdf') {
            const { content, filename } = call.args as any;
            generatePDFFromContent(content, filename);
            
            // We still want a text response
            data = {
              text: `I've generated the PDF document for you${filename ? ` as "${filename}"` : ""}. It should be downloading now.`,
              intent: 'general',
              confidence: 1.0
            };
          }
        }
      } else {
        data = JSON.parse(response.text);
      }

      // Handle Image Generation
      if (data.intent === 'image_gen') {
        try {
          const imgResponse = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image',
            contents: { parts: [{ text: userMessage.content }] },
            config: {
              imageConfig: {
                aspectRatio: "1:1"
              }
            }
          });

          for (const part of imgResponse.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData) {
              data.generatedImage = `data:image/png;base64,${part.inlineData.data}`;
              break;
            }
          }
        } catch (imgError) {
          console.error("Image generation failed:", imgError);
          data.text += "\n\n*(Note: Image generation failed, but I can still chat with you!)*";
        }
      }
      
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.text || "I'm sorry, I encountered an error.",
        agent: data.intent || 'general',
        confidence: data.confidence,
        generatedImage: data.generatedImage
      };

      setMessages(prev => [...prev, assistantMessage]);
      setActiveAgent(assistantMessage.agent || 'general');
    } catch (error: any) {
      console.error(error);
      const errorMessage: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: `**Error:** ${error.message || "Failed to connect to the server. Please check your connection and try again."}`,
        agent: 'general'
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    (handleSendRef as any).current = handleSend;
  }, [handleSend]);

  const startNewChat = () => {
    const newId = Date.now().toString();
    const newSession: RecentChat = {
      id: newId,
      title: 'New Chat',
      timestamp: formatTimestamp(new Date()),
      icon: Sparkles,
      messages: [
        {
          id: '1',
          role: 'assistant',
          content: "Hello! I am **PolyVerse AI**, your advanced multi-agent assistant. How can I help you today?",
          agent: 'general',
          confidence: 1.0
        }
      ]
    };
    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newId);
  };

  const renameSession = (id: string, newTitle: string) => {
    setSessions(prev => {
      const updated = prev.map(s => s.id === id ? { ...s, title: newTitle } : s);
      localStorage.setItem('polyverse_sessions', JSON.stringify(updated.map(s => ({
        ...s,
        iconName: s.icon === Rocket ? 'Rocket' : s.icon === Heart ? 'Heart' : s.icon === Code ? 'Code' : 'Sparkles'
      }))));
      return updated;
    });
    setEditingSessionId(null);
  };

  const handleTTS = async (messageId: string, text: string) => {
    if (isSpeaking === messageId) {
      stopTTS();
      return;
    }

    try {
      setIsSpeaking(messageId);
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error("Gemini API key not found");

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Read this clearly: ${text}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        playPCM(base64Audio, messageId);
      } else {
        setIsSpeaking(null);
      }
    } catch (error) {
      console.error("TTS Error:", error);
      setIsSpeaking(null);
    }
  };

  const playPCM = (base64Data: string, messageId: string) => {
    stopTTS();

    const binaryString = atob(base64Data);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const int16Array = new Int16Array(bytes.buffer);
    const float32Array = new Float32Array(int16Array.length);
    for (let i = 0; i < int16Array.length; i++) {
      float32Array[i] = int16Array[i] / 32768;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }

    const audioBuffer = audioContextRef.current.createBuffer(1, float32Array.length, 24000);
    audioBuffer.getChannelData(0).set(float32Array);

    const source = audioContextRef.current.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioContextRef.current.destination);
    source.onended = () => {
      setIsSpeaking(null);
    };
    
    audioSourceRef.current = source;
    source.start();
  };

  const stopTTS = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch (e) {
        // Ignore if already stopped
      }
      audioSourceRef.current = null;
    }
    setIsSpeaking(null);
  };

  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSessions(prev => {
      const updated = prev.filter(s => s.id !== id);
      if (updated.length === 0) {
        const newId = Date.now().toString();
        const defaultSession: RecentChat = {
          id: newId,
          title: 'New Chat',
          timestamp: formatTimestamp(new Date()),
          icon: Sparkles,
          messages: [
            {
              id: '1',
              role: 'assistant',
              content: "Hello! I am **PolyVerse AI**, your advanced multi-agent assistant. How can I help you today?",
              agent: 'general',
              confidence: 1.0
            }
          ]
        };
        localStorage.setItem('polyverse_sessions', JSON.stringify([{
          ...defaultSession,
          iconName: 'Sparkles'
        }]));
        setActiveSessionId(newId);
        return [defaultSession];
      }
      if (id === activeSessionId) {
        setActiveSessionId(updated[0].id);
      }
      localStorage.setItem('polyverse_sessions', JSON.stringify(updated.map(s => ({
        ...s,
        iconName: s.icon === Rocket ? 'Rocket' : s.icon === Heart ? 'Heart' : s.icon === Code ? 'Code' : 'Sparkles'
      }))));
      return updated;
    });
  };

  const clearAllHistory = () => {
    if (window.confirm("Are you sure you want to clear all chat history? This cannot be undone.")) {
      const newId = Date.now().toString();
      const defaultSession: RecentChat = {
        id: newId,
        title: 'New Chat',
        timestamp: formatTimestamp(new Date()),
        icon: Sparkles,
        messages: [
          {
            id: '1',
            role: 'assistant',
            content: "Hello! I am **PolyVerse AI**, your advanced multi-agent assistant. How can I help you today?",
            agent: 'general',
            confidence: 1.0
          }
        ]
      };
      setSessions([defaultSession]);
      setActiveSessionId(newId);
      localStorage.setItem('polyverse_sessions', JSON.stringify([{
        ...defaultSession,
        iconName: 'Sparkles'
      }]));
    }
  };

  const filteredSessions = sessions.filter(s => 
    s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.messages.some(m => m.content.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="flex h-screen font-sans text-[#1A1A1A] relative overflow-hidden">
      {/* Floating Cartoon Background Elements */}
      <div className="absolute top-10 left-10 text-blue-200 opacity-20 animate-float pointer-events-none">
        <Ghost size={120} />
      </div>
      <div className="absolute bottom-20 right-10 text-pink-200 opacity-20 animate-float-delayed pointer-events-none">
        <Rabbit size={150} />
      </div>
      <div className="absolute top-1/2 left-1/4 text-purple-200 opacity-10 animate-float pointer-events-none">
        <Cat size={80} />
      </div>

      {/* Sidebar Overlay for Mobile */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 w-72 bg-gradient-to-br from-indigo-50/90 via-white/80 to-purple-50/90 backdrop-blur-2xl border-r border-white/40 p-6 z-40 shadow-[0_0_50px_rgba(79,70,229,0.1)] transition-transform duration-500 ease-in-out md:relative md:translate-x-0 flex flex-col",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex items-center justify-between mb-10">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-600 rounded-2xl flex items-center justify-center shadow-[0_8px_20px_rgba(79,70,229,0.3)] transform hover:rotate-12 transition-transform duration-300">
              <Sparkles className="text-white w-7 h-7" />
            </div>
            <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent font-cartoon">
              {getInitials(USER_NAME)}'s {APP_NAME}
            </h1>
          </div>
          <button 
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-6 flex-1 overflow-y-auto custom-scrollbar pr-1">
          <div className="relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-indigo-500 to-purple-600 rounded-2xl blur opacity-10 group-hover:opacity-20 transition duration-500"></div>
            <div className="relative bg-gradient-to-br from-indigo-50/50 to-purple-50/50 backdrop-blur-sm p-4 rounded-2xl border border-white/60 shadow-sm mb-2">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-gradient-to-br from-yellow-100 to-orange-100 rounded-lg text-orange-600 shadow-inner">
                  <Smile className="w-5 h-5 animate-bounce" />
                </div>
                <p className="text-[10px] font-black text-gray-600 uppercase tracking-[0.2em]">Meet the Crew!</p>
              </div>
              <p className="text-[10px] text-gray-500 leading-relaxed mb-3 font-medium">Our AI agents are ready to help you explore the universe!</p>
              <button 
                onClick={startNewChat}
                className="w-full py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-[0_4px_12px_rgba(79,70,229,0.3)] hover:shadow-[0_6px_16px_rgba(79,70,229,0.4)] hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2"
              >
                <Sparkles size={14} />
                New Chat
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.25em] mb-4 px-2 flex items-center gap-2">
              <span className="w-1 h-1 rounded-full bg-indigo-400" />
              Active Agents
            </p>
            <div className="space-y-2">
              {AGENTS.map((agent) => (
                <div 
                  key={agent.id}
                  onClick={() => setActiveAgent(agent.id)}
                  className={cn(
                    "flex items-center gap-3 p-3 rounded-2xl transition-all duration-500 group cursor-pointer relative overflow-hidden",
                    activeAgent === agent.id 
                      ? "bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white shadow-[0_8px_20px_rgba(79,70,229,0.25)] scale-[1.02]" 
                      : "hover:bg-white/80 text-[#4B5563] hover:shadow-md border border-transparent hover:border-indigo-100"
                  )}
                >
                  {activeAgent === agent.id && (
                    <motion.div 
                      layoutId="agent-bg"
                      className="absolute inset-0 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 -z-10"
                    />
                  )}
                  <div className={cn(
                    "p-2 rounded-xl transition-all duration-300 shadow-sm",
                    activeAgent === agent.id ? "bg-white/20 rotate-12" : "bg-white/60 group-hover:bg-white group-hover:rotate-6"
                  )}>
                    <agent.icon className={cn("w-5 h-5", activeAgent === agent.id ? "text-white" : agent.color)} />
                  </div>
                  <span className="text-sm font-bold tracking-tight">{agent.name}</span>
                  {activeAgent === agent.id && (
                    <motion.div 
                      layoutId="active-dot" 
                      className="ml-auto w-2 h-2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,1)]" 
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-indigo-100/50">
            <div className="flex items-center justify-between mb-4 px-2">
              <div className="flex items-center gap-2">
                <p className="text-[10px] font-black text-purple-400 uppercase tracking-[0.25em] flex items-center gap-2">
                  <span className="w-1 h-1 rounded-full bg-purple-400" />
                  Chat History
                </p>
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
              </div>
              <button 
                onClick={clearAllHistory}
                className="text-[9px] font-black text-rose-500 hover:text-rose-600 transition-colors flex items-center gap-1 uppercase tracking-widest"
              >
                <Trash2 className="w-2.5 h-2.5" />
                Clear
              </button>
            </div>

            <div className="px-2 mb-4">
              <div className="relative group">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 group-focus-within:text-indigo-500 transition-colors" />
                <input 
                  type="text"
                  placeholder="Search history..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white/80 border border-indigo-100 rounded-xl py-2.5 pl-9 pr-4 text-[10px] font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500/30 transition-all placeholder:text-gray-400 shadow-sm"
                />
              </div>
            </div>

            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar">
              {filteredSessions.length > 0 ? (
                filteredSessions.map((chat) => (
                  <div 
                    key={chat.id}
                    onClick={() => setActiveSessionId(chat.id)}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-xl transition-all duration-300 cursor-pointer group relative border",
                      activeSessionId === chat.id 
                        ? "bg-white border-indigo-100 shadow-md text-indigo-600" 
                        : "bg-white/40 border-transparent hover:bg-white/80 hover:border-indigo-50 text-[#6B7280] hover:text-indigo-600"
                    )}
                  >
                    <div className={cn(
                      "p-2 rounded-lg transition-all duration-300 shadow-sm",
                      activeSessionId === chat.id ? "bg-indigo-600 text-white rotate-6" : "bg-white/60 group-hover:bg-indigo-50"
                    )}>
                      <chat.icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      {editingSessionId === chat.id ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input 
                            autoFocus
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') renameSession(chat.id, editingTitle);
                              if (e.key === 'Escape') setEditingSessionId(null);
                            }}
                            className="w-full bg-white border border-indigo-200 rounded-lg px-2 py-1 text-[10px] font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                          <button 
                            onClick={() => renameSession(chat.id, editingTitle)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-[11px] font-bold truncate tracking-tight">{chat.title}</p>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[9px] text-gray-400 truncate flex-1 font-medium">
                              {chat.messages[chat.messages.length - 1]?.content || 'No messages'}
                            </p>
                            <p className="text-[8px] font-black text-gray-300 whitespace-nowrap uppercase">{chat.timestamp}</p>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {editingSessionId !== chat.id && (
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingSessionId(chat.id);
                            setEditingTitle(chat.title);
                          }}
                          className="p-1.5 rounded-lg hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button 
                        onClick={(e) => deleteSession(e, chat.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-50 text-gray-400 hover:text-rose-600 opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-10 bg-white/20 rounded-2xl border border-dashed border-gray-200">
                  <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">No history yet</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-auto pt-6">
          <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-2xl blur opacity-20 group-hover:opacity-40 transition duration-1000"></div>
            <div className="relative flex items-center gap-3 p-4 bg-gradient-to-br from-white/90 to-indigo-50/50 backdrop-blur-md rounded-2xl border border-white/60 shadow-xl">
              <div className="relative">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 border-2 border-white shadow-lg transform group-hover:rotate-6 transition-transform duration-300" />
                <div className="absolute -bottom-1 -right-1 bg-emerald-500 w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-black text-gray-800 truncate tracking-tight">{USER_NAME}</p>
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                  <p className="text-[9px] font-black text-purple-600 uppercase tracking-widest">Premium Explorer</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col relative z-10 w-full overflow-hidden">
        {/* Header */}
        <header className="h-20 bg-white/40 backdrop-blur-xl border-b border-white/20 flex items-center justify-between px-4 md:px-10 sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden p-2 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
            >
              <Menu className="w-6 h-6" />
            </button>
            <div className="p-2 bg-emerald-100 rounded-xl hidden sm:block">
              <Bird className="w-5 h-5 text-emerald-600 animate-float" />
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-widest">System Status</span>
              <span className="text-xs sm:text-sm font-bold text-gray-700 truncate max-w-[150px] sm:max-w-none">PolyVerse Engine v2.5 Online</span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={downloadFullChatAsPDF}
              className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-white border border-gray-100 hover:shadow-lg transition-all text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-gray-500 hover:text-indigo-600"
            >
              <FileText className="w-3.5 h-3.5 sm:w-4 h-4" />
              <span className="hidden xs:inline">Export Chat</span>
              <span className="xs:hidden">Export</span>
            </button>
          </div>
        </header>

        {/* Messages */}
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-10 space-y-6 sm:space-y-10 scroll-smooth"
        >
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={cn(
                  "flex gap-3 sm:gap-6 max-w-4xl mx-auto w-full",
                  msg.role === 'user' ? "flex-row-reverse" : "flex-row"
                )}
              >
                <div className={cn(
                  "w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg transform transition-transform hover:scale-110",
                  msg.role === 'user' 
                    ? "bg-gradient-to-br from-indigo-500 to-blue-600 text-white" 
                    : "bg-white text-indigo-600 border border-indigo-50"
                )}>
                  {msg.role === 'user' ? <User className="w-5 h-5 sm:w-6 sm:h-6" /> : <Bot className="w-5 h-5 sm:w-6 sm:h-6" />}
                </div>

                <div className={cn(
                  "flex flex-col gap-2 max-w-[85%] sm:max-w-[80%]",
                  msg.role === 'user' ? "items-end" : "items-start"
                )}>
                  <div className={cn(
                    "p-4 sm:p-6 rounded-2xl sm:rounded-3xl shadow-xl prose prose-sm max-w-none w-full break-words",
                    msg.role === 'user' 
                      ? "bg-gradient-to-br from-indigo-600 to-blue-700 text-white rounded-tr-none" 
                      : "bg-white text-gray-800 rounded-tl-none border border-gray-100"
                  )}>
                    <ReactMarkdown>{msg.content}</ReactMarkdown>
                    
                    {msg.image && (
                      <div className="mt-4 rounded-2xl overflow-hidden border-4 border-white/20 shadow-2xl">
                        <img src={msg.image} alt="User upload" className="max-w-full h-auto" referrerPolicy="no-referrer" />
                      </div>
                    )}

                    {msg.generatedImage && (
                      <div className="mt-6 space-y-4">
                        <div className="rounded-2xl overflow-hidden border-4 border-indigo-100 shadow-2xl group relative">
                          <img src={msg.generatedImage} alt="AI Generated" className="w-full h-auto" referrerPolicy="no-referrer" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <a 
                              href={msg.generatedImage} 
                              download="polyverse-gen.png"
                              className="bg-white text-black px-6 py-3 rounded-xl font-bold text-sm flex items-center gap-2 transform translate-y-4 group-hover:translate-y-0 transition-transform"
                            >
                              <Download className="w-4 h-4" />
                              Save to Device
                            </a>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-4 px-2 w-full">
                      <div className="flex items-center gap-2 bg-white/60 backdrop-blur-sm px-3 py-1.5 rounded-full border border-white/40 shadow-sm">
                        <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                        <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest">{msg.intent || 'general'}</span>
                        <div className="w-[1px] h-3 bg-indigo-200 mx-1" />
                        <span className="text-[10px] font-bold text-gray-500">{Math.round((msg.confidence || 0) * 100)}% Match</span>
                      </div>
                      
                      <button 
                        onClick={() => downloadMessageAsPDF(msg)}
                        className="ml-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white transition-all text-[10px] font-bold uppercase tracking-widest shadow-sm"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>

                      <button 
                        onClick={() => handleTTS(msg.id, msg.content)}
                        className={cn(
                          "flex items-center gap-2 px-3 py-1.5 rounded-full transition-all text-[10px] font-bold uppercase tracking-widest shadow-sm",
                          isSpeaking === msg.id 
                            ? "bg-rose-100 text-rose-600 hover:bg-rose-600 hover:text-white" 
                            : "bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white"
                        )}
                      >
                        {isSpeaking === msg.id ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        {isSpeaking === msg.id ? "Stop" : "Listen"}
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {isLoading && (
            <div className="flex gap-6 max-w-4xl mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-white border border-indigo-50 flex items-center justify-center flex-shrink-0 shadow-md">
                <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
              </div>
              <div className="bg-white/60 backdrop-blur-sm border border-white/40 p-6 rounded-3xl rounded-tl-none shadow-xl">
                <div className="flex gap-2">
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Input Area */}
        <div className="p-4 sm:p-6 md:p-10 bg-gradient-to-t from-white via-white/80 to-transparent sticky bottom-0 z-20">
          <div className="max-w-4xl mx-auto relative">
            {selectedImage && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="absolute -top-20 sm:-top-24 left-0 p-2 sm:p-3 bg-white rounded-2xl shadow-2xl border border-indigo-50 flex items-center gap-3"
              >
                <img src={selectedImage} alt="Preview" className="w-12 h-12 sm:w-16 sm:h-16 object-cover rounded-xl" referrerPolicy="no-referrer" />
                <button 
                  onClick={() => setSelectedImage(null)}
                  className="p-1 sm:p-1.5 bg-rose-100 text-rose-600 rounded-lg hover:bg-rose-600 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5 sm:w-4 h-4" />
                </button>
              </motion.div>
            )}
            
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-[1.5rem] sm:rounded-[2rem] blur opacity-20 group-focus-within:opacity-40 transition duration-1000"></div>
              <div className="relative bg-white rounded-[1.4rem] sm:rounded-[1.8rem] shadow-2xl border border-gray-100 flex items-center p-1.5 sm:p-2 pr-2 sm:pr-4">
                <input 
                  type="file"
                  id="image-upload"
                  className="hidden"
                  accept="image/*"
                  onChange={handleImageUpload}
                />
                <label 
                  htmlFor="image-upload"
                  className="p-2 sm:p-4 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl sm:rounded-2xl cursor-pointer transition-all"
                >
                  <Paperclip className="w-5 h-5 sm:w-6 h-6" />
                </label>

                <button 
                  onClick={toggleRecording}
                  className={cn(
                    "p-2 sm:p-4 rounded-xl sm:rounded-2xl transition-all relative",
                    isRecording 
                      ? "text-rose-600 bg-rose-50 animate-pulse" 
                      : "text-gray-400 hover:text-indigo-600 hover:bg-indigo-50"
                  )}
                >
                  <Mic className="w-5 h-5 sm:w-6 h-6" />
                  {isRecording && (
                    <span className="absolute top-2 right-2 w-1.5 h-1.5 sm:w-2 sm:h-2 bg-rose-500 rounded-full animate-ping" />
                  )}
                </button>
                
                <input 
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Ask PolyVerse..."
                  className="flex-1 bg-transparent border-none focus:ring-0 text-gray-800 placeholder-gray-400 font-medium px-2 sm:px-4 text-sm sm:text-base"
                />
                
                <button 
                  onClick={handleSend}
                  disabled={isLoading || (!input.trim() && !selectedImage)}
                  className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-2.5 sm:p-4 rounded-xl sm:rounded-2xl shadow-lg hover:shadow-indigo-200 hover:scale-105 disabled:opacity-50 disabled:scale-100 transition-all"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 animate-spin" /> : <Send className="w-5 h-5 sm:w-6 sm:h-6" />}
                </button>
              </div>
            </div>
            <p className="text-center mt-3 sm:mt-4 text-[8px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-[0.15em] sm:tracking-[0.2em]">
              Powered by PolyVerse Engine • Multimodal Intelligence
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
