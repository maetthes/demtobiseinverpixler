import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, Download, Settings2, Image as ImageIcon, Video, Type, Play, Pause, Activity } from 'lucide-react';
import { generateDepixelVideo, renderFrameToContext, type RenderSettings, type TextOverlaySettings } from './utils/videoEncoder';
import { type EasingType, getEasingPath } from './utils/easing';

function App() {
  // App State
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  
  // Settings State
  const [duration, setDuration] = useState(5);
  const [fps, setFps] = useState(30);
  const [resolution, setResolution] = useState('1080p');
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  
  const [startPixelSize, setStartPixelSize] = useState(80);
  const [endPixelSize] = useState(1);
  const [easing, setEasing] = useState<EasingType>('ease-out');
  
  const [showProgressBar, setShowProgressBar] = useState(true);
  
  // Text Overlay State
  const [showText, setShowText] = useState(true);
  const [textSettings, setTextSettings] = useState<TextOverlaySettings>({
    text: 'Wer ist das?',
    fontSize: 120,
    color: '#ffffff',
    bgColor: '#ec4899',
    bgOpacity: 80,
    opacity: 100,
    fadeTime: 80 // Fades out after 80% progress
  });

  // Preview State
  const [previewProgress, setPreviewProgress] = useState(0); // 0 to 1
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  const [isPlaying, setIsPlaying] = useState(false);
  
  useEffect(() => {
    if (!isPlaying) return;
    let animationFrameId: number;
    let startTime = performance.now();
    let startProgress = previewProgress;
    
    // If we're at the end, restart from 0
    if (startProgress >= 1) {
      startProgress = 0;
      setPreviewProgress(0);
    }

    const animate = (time: number) => {
      const elapsed = (time - startTime) / 1000;
      let newProgress = startProgress + (elapsed / duration);
      
      if (newProgress >= 1) {
        newProgress = 1;
        setPreviewProgress(1);
        setIsPlaying(false);
      } else {
        setPreviewProgress(newProgress);
        animationFrameId = requestAnimationFrame(animate);
      }
    };
    
    animationFrameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isPlaying, duration]);

  
  // Encoding State
  const [isEncoding, setIsEncoding] = useState(false);
  const [encodeProgress, setEncodeProgress] = useState(0);
  const [encodeStatus, setEncodeStatus] = useState('');

  // Handle Resolution Changes
  useEffect(() => {
    switch(resolution) {
      case '720p': setWidth(1280); setHeight(720); break;
      case '1080p': setWidth(1920); setHeight(1080); break;
      case '4K': setWidth(3840); setHeight(2160); break;
      case 'square': setWidth(1080); setHeight(1080); break;
      case 'portrait': setWidth(1080); setHeight(1920); break;
    }
  }, [resolution]);

  // Handle Image Upload
  const handleImageUpload = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setImageFile(file);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setPreviewProgress(0);
    };
    img.src = url;
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleImageUpload(e.dataTransfer.files[0]);
    }
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleImageUpload(e.target.files[0]);
    }
  };

  // Preview Rendering
  const updatePreview = useCallback(() => {
    if (!image || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const totalFrames = duration * fps;
    const currentFrame = Math.round(previewProgress * (totalFrames - 1));

    const settings: RenderSettings = {
      image,
      duration,
      fps,
      width,
      height,
      startPixelSize,
      endPixelSize,
      easing,
      textOverlay: showText ? textSettings : undefined,
      showProgressBar
    };

    renderFrameToContext(ctx, settings, currentFrame, totalFrames, width, height);
  }, [image, previewProgress, duration, fps, width, height, startPixelSize, endPixelSize, easing, showText, textSettings, showProgressBar]);

  // Re-render preview whenever settings or progress change
  useEffect(() => {
    updatePreview();
  }, [updatePreview]);

  // Generate MP4
  const handleGenerate = async () => {
    if (!image || !imageFile) return;
    setIsEncoding(true);
    setEncodeProgress(0);
    setEncodeStatus('Starting...');

    try {
      const settings: RenderSettings = {
        imageFile,
        image,
        duration,
        fps,
        width,
        height,
        startPixelSize,
        endPixelSize,
        easing,
        textOverlay: showText ? textSettings : undefined,
        showProgressBar
      };

      const { blob } = await generateDepixelVideo(settings, (progress, _phase, details) => {
        setEncodeProgress(progress);
        if (details) setEncodeStatus(details);
      });

      // Download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = `depixel-reveal-${Date.now()}.mp4`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      
      setEncodeStatus('Video downloaded successfully!');
      setTimeout(() => setEncodeStatus(''), 3000);
    } catch (err: any) {
      console.error(err);
      setEncodeStatus(`Error: ${err.message || 'Generation failed'}`);
    } finally {
      setIsEncoding(false);
    }
  };

  return (
    <div className="app-container">
      {/* Header spanning top */}
      <header className="app-header">
        <h1>Verpixler 🌀</h1>
        <p className="app-subtitle">Create premium depixelation reveal videos for your quizzes.</p>
      </header>

      {/* Left Sidebar - Settings Controls */}
      <aside className="controls-sidebar">
        
        {/* Video Dimensions & Timing */}
        <div className="glass-panel">
          <div className="control-group-header">
            <h3><Video size={18} className="inline-icon" /> Video Settings</h3>
          </div>
          <div className="control-group">
            <div className="input-row">
              <div>
                <label>Resolution</label>
                <select className="input-field" value={resolution} onChange={e => setResolution(e.target.value)}>
                  <option value="1080p">1080p (1920x1080)</option>
                  <option value="720p">720p (1280x720)</option>
                  <option value="4K">4K (3840x2160)</option>
                  <option value="square">Square (1080x1080)</option>
                  <option value="portrait">Portrait (1080x1920)</option>
                </select>
              </div>
              <div>
                <label>Framerate</label>
                <select className="input-field" value={fps} onChange={e => setFps(Number(e.target.value))}>
                  <option value={24}>24 FPS (Cinematic)</option>
                  <option value={30}>30 FPS (Standard)</option>
                  <option value={60}>60 FPS (Smooth)</option>
                </select>
              </div>
            </div>
            
            <div className="range-container">
              <div className="range-header">
                <label>Duration (Seconds)</label>
                <span className="range-value">{duration}s</span>
              </div>
              <input 
                type="range" min="1" max="60" step="0.5" 
                value={duration} onChange={e => setDuration(Number(e.target.value))} 
              />
            </div>
          </div>
        </div>

        {/* Pixelation Config */}
        <div className="glass-panel">
          <div className="control-group-header">
            <h3><Activity size={18} className="inline-icon" /> Pixelation Effect</h3>
          </div>
          <div className="control-group">
            <div className="range-container">
              <div className="range-header">
                <label>Starting Block Size</label>
                <span className="range-value">{startPixelSize}px</span>
              </div>
              <input 
                type="range" min="10" max="250" step="5" 
                value={startPixelSize} onChange={e => setStartPixelSize(Number(e.target.value))} 
              />
            </div>
            
            <div>
              <label>Animation Easing</label>
              <div className="input-row" style={{ alignItems: 'center' }}>
                <select className="input-field" value={easing} onChange={e => setEasing(e.target.value as EasingType)}>
                  <option value="linear">Linear</option>
                  <option value="ease-in">Ease In (Slow start)</option>
                  <option value="ease-out">Ease Out (Slow end)</option>
                  <option value="ease-in-out">Ease In-Out (Smooth)</option>
                  <option value="exponential">Exponential (Sharp)</option>
                  <option value="bounce">Bounce (Playful)</option>
                </select>
                <div className="curve-visualizer">
                  <svg viewBox="0 0 100 100" width="40" height="40">
                    <path d={getEasingPath(easing)} fill="none" stroke="var(--primary-accent)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Quiz Text Overlay */}
        <div className="glass-panel">
          <div className="control-group-header">
            <h3><Type size={18} className="inline-icon" /> Quiz Overlay</h3>
            <label className="switch">
              <input type="checkbox" checked={showText} onChange={e => setShowText(e.target.checked)} />
              <span className="slider"></span>
            </label>
          </div>
          
          {showText && (
            <div className="control-group">
              <input 
                type="text" 
                className="input-field" 
                value={textSettings.text} 
                onChange={e => setTextSettings({...textSettings, text: e.target.value})}
                placeholder="e.g. Who is this?"
              />
              
              <div className="input-row" style={{ marginTop: '0.5rem' }}>
                <div className="range-container">
                  <div className="range-header">
                    <label>Font Size</label>
                    <span className="range-value">{textSettings.fontSize}px</span>
                  </div>
                  <input 
                    type="range" min="20" max="300" step="5" 
                    value={textSettings.fontSize} 
                    onChange={e => setTextSettings({...textSettings, fontSize: Number(e.target.value)})} 
                  />
                </div>
                
                <div className="range-container">
                  <div className="range-header">
                    <label>Fade Out Point</label>
                    <span className="range-value">{textSettings.fadeTime}%</span>
                  </div>
                  <input 
                    type="range" min="10" max="100" step="5" 
                    value={textSettings.fadeTime} 
                    onChange={e => setTextSettings({...textSettings, fadeTime: Number(e.target.value)})} 
                  />
                </div>
              </div>

              <div className="input-row" style={{ marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input 
                    type="color" 
                    value={textSettings.color} 
                    onChange={e => setTextSettings({...textSettings, color: e.target.value})} 
                  />
                  <label style={{ margin: 0 }}>Text Color</label>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input 
                    type="color" 
                    value={textSettings.bgColor} 
                    onChange={e => setTextSettings({...textSettings, bgColor: e.target.value})} 
                  />
                  <label style={{ margin: 0 }}>Bg Color</label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Global Settings */}
        <div className="glass-panel">
           <div className="switch-group">
              <label style={{ margin: 0 }}>Show Neon Progress Bar</label>
              <label className="switch">
                <input type="checkbox" checked={showProgressBar} onChange={e => setShowProgressBar(e.target.checked)} />
                <span className="slider"></span>
              </label>
           </div>
        </div>
      </aside>

      {/* Main Content Area - Preview & Upload */}
      <main className="preview-area">
        {!image ? (
          <div className="glass-panel interactive" style={{ padding: '0', overflow: 'hidden' }}>
            <label 
              className={`dropzone ${isDragging ? 'drag-active' : ''}`}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
            >
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={onFileSelect} />
              <Upload className="dropzone-icon" />
              <div className="dropzone-text">
                <span>Click to upload</span> or drag and drop<br />
                JPG, PNG, WebP
              </div>
            </label>
          </div>
        ) : (
          <div className="glass-panel">
             <div className="control-group-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ImageIcon size={18} className="inline-icon" /> 
                  <h3 style={{ margin: 0 }}>Live Preview</h3>
                </div>
                <div>
                  <button className="btn-icon" onClick={() => setIsPlaying(!isPlaying)} title={isPlaying ? "Pause Preview" : "Play Preview"}>
                    {isPlaying ? <Pause size={18} /> : <Play size={18} />}
                  </button>
                  <button className="btn-icon" onClick={() => setImage(null)} title="Change Image">
                    <Settings2 size={18} />
                  </button>
                </div>
             </div>
             
             <div className="canvas-container" style={{ aspectRatio: `${width} / ${height}` }}>
                <canvas 
                  ref={canvasRef} 
                  width={width} 
                  height={height} 
                />
             </div>

             <div className="timeline-container" style={{ marginTop: '1.5rem' }}>
                <div className="timeline-header">
                  <span>Start (Pixelated)</span>
                  <span style={{ color: 'var(--primary-accent)' }}>{Math.round(previewProgress * duration * 10) / 10}s</span>
                  <span>End (Revealed)</span>
                </div>
                <input 
                  type="range" 
                  min="0" max="1" step="0.001" 
                  value={previewProgress} 
                  onChange={e => {
                    setIsPlaying(false);
                    setPreviewProgress(Number(e.target.value));
                  }} 
                  style={{ width: '100%' }}
                />
             </div>
          </div>
        )}

        {/* Action Button */}
        <button 
          className="btn btn-primary" 
          style={{ width: '100%', padding: '1.25rem', fontSize: '1.1rem' }}
          disabled={!image || isEncoding}
          onClick={handleGenerate}
        >
          {isEncoding ? (
            <>
              <Activity className="animate-spin" size={20} />
              {encodeStatus || 'Encoding...'} ({encodeProgress}%)
            </>
          ) : (
            <>
              <Download size={20} /> Generate MP4 Video
            </>
          )}
        </button>
        
        {isEncoding && (
          <div className="progress-container">
            <div className="progress-bar" style={{ width: `${encodeProgress}%` }}></div>
          </div>
        )}
      </main>

      {/* Status Toasts */}
      {encodeStatus && encodeProgress === 100 && (
        <div className="status-toast success">
          <Play size={24} color="var(--success-color)" />
          <div>
            <h4 style={{ margin: 0, color: 'var(--success-color)' }}>Success</h4>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{encodeStatus}</p>
          </div>
        </div>
      )}
      
      {encodeStatus.startsWith('Error') && (
        <div className="status-toast error">
          <Activity size={24} color="var(--error-color)" />
          <div>
            <h4 style={{ margin: 0, color: 'var(--error-color)' }}>Generation Failed</h4>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{encodeStatus}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
