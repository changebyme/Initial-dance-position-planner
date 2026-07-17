import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import {
  Stage,
  Layer,
  Rect,
  Circle,
  Text,
  Line,
  Group,
} from 'react-konva'
import './App.css'

type Position = {
  x: number
  y: number
}

type Dancer = {
  id: number
  name: string
  x: number
  y: number
  color: string
}

type FormationKeyframe = {
  id: number
  name: string
  beat: number
  positions: Record<number, Position>
}

type ProjectSnapshot = {
  version: number
  projectName: string
  dancers: Dancer[]
  keyframes: FormationKeyframe[]
  bpm: number
  currentBeat: number
  formationName: string
  selectedKeyframeId: number | null
  showRoutes: boolean
  musicFileName?: string
  beatZeroOffset?: number
}

const STORAGE_KEY = 'dance-position-planner-project'

const GRID_COLUMNS = 14
const GRID_ROWS = 10
const CELL_SIZE = 60
const SNAP_SIZE = CELL_SIZE / 2
const STAGE_WIDTH = GRID_COLUMNS * CELL_SIZE
const STAGE_HEIGHT = GRID_ROWS * CELL_SIZE
const DANCER_RADIUS = 24

const dancerColors = [
  '#ef4444',
  '#3b82f6',
  '#22c55e',
  '#f59e0b',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#84cc16',
  '#f97316',
  '#14b8a6',
  '#6366f1',
]

const initialDancers: Dancer[] = [
  {
    id: 1,
    name: '张三',
    x: CELL_SIZE * 3,
    y: CELL_SIZE * 3,
    color: dancerColors[0],
  },
  {
    id: 2,
    name: '李四',
    x: CELL_SIZE * 7,
    y: CELL_SIZE * 5,
    color: dancerColors[1],
  },
  {
    id: 3,
    name: '王五',
    x: CELL_SIZE * 11,
    y: CELL_SIZE * 3,
    color: dancerColors[2],
  },
]

const initialKeyframes: FormationKeyframe[] = [
  {
    id: 1,
    name: '初始站位',
    beat: 0,
    positions: {
      1: { x: CELL_SIZE * 3, y: CELL_SIZE * 3 },
      2: { x: CELL_SIZE * 7, y: CELL_SIZE * 5 },
      3: { x: CELL_SIZE * 11, y: CELL_SIZE * 3 },
    },
  },
  {
    id: 2,
    name: '第一个八拍结束',
    beat: 8,
    positions: {
      1: { x: CELL_SIZE * 4, y: CELL_SIZE * 7 },
      2: { x: CELL_SIZE * 7, y: CELL_SIZE * 2 },
      3: { x: CELL_SIZE * 10, y: CELL_SIZE * 7 },
    },
  },
]

function createPositionsFromDancers(
  dancers: Dancer[],
): Record<number, Position> {
  const positions: Record<number, Position> = {}

  dancers.forEach((dancer) => {
    positions[dancer.id] = {
      x: dancer.x,
      y: dancer.y,
    }
  })

  return positions
}

function cloneInitialDancers(): Dancer[] {
  return initialDancers.map((dancer) => ({ ...dancer }))
}

function cloneInitialKeyframes(): FormationKeyframe[] {
  return initialKeyframes.map((keyframe) => {
    const positions: Record<number, Position> = {}

    Object.entries(keyframe.positions).forEach(
      ([dancerId, position]) => {
        positions[Number(dancerId)] = { ...position }
      },
    )

    return {
      ...keyframe,
      positions,
    }
  })
}

function getPositionAtBeat(
  dancerId: number,
  beat: number,
  keyframes: FormationKeyframe[],
  fallbackPosition: Position,
): Position {
  const availableKeyframes = keyframes.filter((keyframe) =>
    Boolean(keyframe.positions[dancerId]),
  )

  if (availableKeyframes.length === 0) {
    return fallbackPosition
  }

  const firstKeyframe = availableKeyframes[0]
  const lastKeyframe =
    availableKeyframes[availableKeyframes.length - 1]

  if (beat <= firstKeyframe.beat) {
    return firstKeyframe.positions[dancerId]
  }

  if (beat >= lastKeyframe.beat) {
    return lastKeyframe.positions[dancerId]
  }

  const nextKeyframeIndex = availableKeyframes.findIndex(
    (keyframe) => keyframe.beat >= beat,
  )

  if (nextKeyframeIndex <= 0) {
    return firstKeyframe.positions[dancerId]
  }

  const previousKeyframe =
    availableKeyframes[nextKeyframeIndex - 1]
  const nextKeyframe = availableKeyframes[nextKeyframeIndex]
  const previousPosition = previousKeyframe.positions[dancerId]
  const nextPosition = nextKeyframe.positions[dancerId]
  const duration = nextKeyframe.beat - previousKeyframe.beat

  if (duration <= 0) {
    return nextPosition
  }

  const progress =
    (beat - previousKeyframe.beat) / duration

  return {
    x:
      previousPosition.x +
      (nextPosition.x - previousPosition.x) * progress,
    y:
      previousPosition.y +
      (nextPosition.y - previousPosition.y) * progress,
  }
}

function moveDancersToBeat(
  dancers: Dancer[],
  beat: number,
  keyframes: FormationKeyframe[],
): Dancer[] {
  return dancers.map((dancer) => {
    const position = getPositionAtBeat(
      dancer.id,
      beat,
      keyframes,
      { x: dancer.x, y: dancer.y },
    )

    return {
      ...dancer,
      x: position.x,
      y: position.y,
    }
  })
}

function formatBeat(beat: number) {
  return Number(beat.toFixed(2))
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00.0'
  }

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds - minutes * 60

  return `${String(minutes).padStart(2, '0')}:${remainingSeconds
    .toFixed(1)
    .padStart(4, '0')}`
}

function loadSavedProject(): ProjectSnapshot | null {
  try {
    const savedProject = localStorage.getItem(STORAGE_KEY)

    if (!savedProject) {
      return null
    }

    const parsedProject = JSON.parse(
      savedProject,
    ) as ProjectSnapshot

    if (
      !Array.isArray(parsedProject.dancers) ||
      !Array.isArray(parsedProject.keyframes)
    ) {
      return null
    }

    return parsedProject
  } catch (error) {
    console.error('读取自动保存项目失败：', error)
    return null
  }
}

function App() {
  const [initialProject] = useState<ProjectSnapshot | null>(
    () => loadSavedProject(),
  )

  const [projectName, setProjectName] = useState(
    initialProject?.projectName ?? '未命名舞蹈',
  )
  const [dancers, setDancers] = useState<Dancer[]>(
    initialProject?.dancers ?? cloneInitialDancers(),
  )
  const [keyframes, setKeyframes] = useState<
    FormationKeyframe[]
  >(
    initialProject?.keyframes ?? cloneInitialKeyframes(),
  )
  const [newDancerName, setNewDancerName] = useState('')
  const [editingDancerId, setEditingDancerId] = useState<
    number | null
  >(null)
  const [editingDancerName, setEditingDancerName] =
    useState('')
  const [currentBeat, setCurrentBeat] = useState(
    initialProject?.currentBeat ?? 0,
  )
  const [formationName, setFormationName] = useState(
    initialProject?.formationName ?? '初始站位',
  )
  const [selectedKeyframeId, setSelectedKeyframeId] =
    useState<number | null>(
      initialProject?.selectedKeyframeId ?? 1,
    )
  const [hasUnsavedChanges, setHasUnsavedChanges] =
    useState(false)
  const [bpm, setBpm] = useState(
    initialProject?.bpm ?? 120,
  )
  const [isPlaying, setIsPlaying] = useState(false)
  const [showRoutes, setShowRoutes] = useState(
    initialProject?.showRoutes ?? true,
  )

  const [musicUrl, setMusicUrl] = useState('')
  const [musicFileName, setMusicFileName] = useState(
    initialProject?.musicFileName ?? '',
  )
  const [musicDuration, setMusicDuration] = useState(0)
  const [beatZeroOffset, setBeatZeroOffset] = useState(
    initialProject?.beatZeroOffset ?? 0,
  )

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const musicObjectUrlRef = useRef<string | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const currentBeatRef = useRef(
    initialProject?.currentBeat ?? 0,
  )

  const sortedKeyframes = useMemo(
    () =>
      [...keyframes].sort(
        (first, second) => first.beat - second.beat,
      ),
    [keyframes],
  )

  const firstBeat =
    sortedKeyframes.length > 0
      ? sortedKeyframes[0].beat
      : 0

  const lastBeat =
    sortedKeyframes.length > 0
      ? sortedKeyframes[sortedKeyframes.length - 1].beat
      : 0

  const timelineMaximum = Math.max(
    8,
    lastBeat,
    currentBeat,
  )

  const currentMusicTime = musicUrl
    ? Math.max(
        0,
        Math.min(
          musicDuration,
          beatZeroOffset + (currentBeat * 60) / bpm,
        ),
      )
    : 0

  useEffect(() => {
    currentBeatRef.current = currentBeat
  }, [currentBeat])

  useEffect(() => {
    if (isPlaying) {
      return
    }

    const saveTimer = window.setTimeout(() => {
      const snapshot: ProjectSnapshot = {
        version: 2,
        projectName,
        dancers,
        keyframes,
        bpm,
        currentBeat,
        formationName,
        selectedKeyframeId,
        showRoutes,
        musicFileName,
        beatZeroOffset,
      }

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(snapshot),
      )
    }, 400)

    return () => {
      window.clearTimeout(saveTimer)
    }
  }, [
    projectName,
    dancers,
    keyframes,
    bpm,
    currentBeat,
    formationName,
    selectedKeyframeId,
    showRoutes,
    musicFileName,
    beatZeroOffset,
    isPlaying,
  ])

  useEffect(() => {
    return () => {
      if (musicObjectUrlRef.current) {
        URL.revokeObjectURL(musicObjectUrlRef.current)
      }
    }
  }, [])

  const snapAndLimitPosition = (
    x: number,
    y: number,
  ): Position => {
    const minimumX =
      Math.ceil(DANCER_RADIUS / SNAP_SIZE) * SNAP_SIZE
    const maximumX =
      Math.floor(
        (STAGE_WIDTH - DANCER_RADIUS) / SNAP_SIZE,
      ) * SNAP_SIZE
    const minimumY =
      Math.ceil(DANCER_RADIUS / SNAP_SIZE) * SNAP_SIZE
    const maximumY =
      Math.floor(
        (STAGE_HEIGHT - DANCER_RADIUS) / SNAP_SIZE,
      ) * SNAP_SIZE
    const snappedX = Math.round(x / SNAP_SIZE) * SNAP_SIZE
    const snappedY = Math.round(y / SNAP_SIZE) * SNAP_SIZE

    return {
      x: Math.max(minimumX, Math.min(maximumX, snappedX)),
      y: Math.max(minimumY, Math.min(maximumY, snappedY)),
    }
  }

  const beatToAudioTime = (
    beat: number,
    bpmValue = bpm,
    offsetValue = beatZeroOffset,
  ) => offsetValue + (beat * 60) / bpmValue

  const audioTimeToBeat = (
    seconds: number,
    bpmValue = bpm,
    offsetValue = beatZeroOffset,
  ) => Math.max(0, ((seconds - offsetValue) * bpmValue) / 60)

  const seekAudioToBeat = (
    beat: number,
    bpmValue = bpm,
    offsetValue = beatZeroOffset,
  ) => {
    const audio = audioRef.current

    if (!audio || !musicUrl || !Number.isFinite(audio.duration)) {
      return
    }

    const desiredTime = beatToAudioTime(
      beat,
      bpmValue,
      offsetValue,
    )

    audio.currentTime = Math.max(
      0,
      Math.min(audio.duration, desiredTime),
    )
  }

  const updateBeatLabels = (beat: number) => {
    const exactKeyframe = sortedKeyframes.find(
      (keyframe) =>
        Math.abs(keyframe.beat - beat) < 0.001,
    )

    if (exactKeyframe) {
      setSelectedKeyframeId(exactKeyframe.id)
      setFormationName(exactKeyframe.name)
    } else {
      setSelectedKeyframeId(null)
      setFormationName(`第 ${formatBeat(beat)} 拍站位`)
    }
  }

  const jumpToBeat = (
    beat: number,
    syncAudio = true,
  ) => {
    const safeBeat = Math.max(0, beat)

    currentBeatRef.current = safeBeat
    setCurrentBeat(safeBeat)
    setDancers((previousDancers) =>
      moveDancersToBeat(
        previousDancers,
        safeBeat,
        sortedKeyframes,
      ),
    )

    updateBeatLabels(safeBeat)

    if (syncAudio) {
      seekAudioToBeat(safeBeat)
    }

    setHasUnsavedChanges(false)
  }

  const finishPlaybackAtLastBeat = () => {
    const audio = audioRef.current
    audio?.pause()

    currentBeatRef.current = lastBeat
    setCurrentBeat(lastBeat)
    setDancers((previousDancers) =>
      moveDancersToBeat(
        previousDancers,
        lastBeat,
        sortedKeyframes,
      ),
    )

    const finalKeyframe =
      sortedKeyframes[sortedKeyframes.length - 1]

    if (finalKeyframe) {
      setSelectedKeyframeId(finalKeyframe.id)
      setFormationName(finalKeyframe.name)
    }

    setIsPlaying(false)
  }

  useEffect(() => {
    if (!isPlaying) {
      return
    }

    let previousTimestamp = performance.now()

    const animate = (timestamp: number) => {
      let nextBeat: number

      const audio = audioRef.current

      if (musicUrl && audio) {
        nextBeat = audioTimeToBeat(audio.currentTime)
      } else {
        const elapsedSeconds =
          (timestamp - previousTimestamp) / 1000
        previousTimestamp = timestamp
        nextBeat =
          currentBeatRef.current +
          elapsedSeconds * (bpm / 60)
      }

      nextBeat = Math.min(nextBeat, lastBeat)
      currentBeatRef.current = nextBeat
      setCurrentBeat(nextBeat)
      setDancers((previousDancers) =>
        moveDancersToBeat(
          previousDancers,
          nextBeat,
          sortedKeyframes,
        ),
      )

      if (nextBeat >= lastBeat - 0.0001) {
        finishPlaybackAtLastBeat()
        return
      }

      animationFrameRef.current =
        requestAnimationFrame(animate)
    }

    animationFrameRef.current =
      requestAnimationFrame(animate)

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [
    bpm,
    beatZeroOffset,
    isPlaying,
    lastBeat,
    musicUrl,
    sortedKeyframes,
  ])

  const startPlayback = async () => {
    if (sortedKeyframes.length < 2) {
      window.alert('至少需要两个关键帧才能播放。')
      return
    }

    if (hasUnsavedChanges) {
      const shouldContinue = window.confirm(
        '当前站位尚未保存为关键帧。播放后，当前修改会被覆盖。是否继续？',
      )

      if (!shouldContinue) {
        return
      }

      setHasUnsavedChanges(false)
    }

    let startBeat = currentBeatRef.current

    if (startBeat < firstBeat || startBeat >= lastBeat) {
      startBeat = firstBeat
      jumpToBeat(firstBeat)
    }

    if (musicUrl && audioRef.current) {
      seekAudioToBeat(startBeat)

      try {
        await audioRef.current.play()
      } catch (error) {
        console.error('音乐播放失败：', error)
        window.alert(
          '浏览器没有开始播放音乐。请重新点击播放，或重新上传音乐文件。',
        )
        return
      }
    }

    setIsPlaying(true)
  }

  const pausePlayback = () => {
    audioRef.current?.pause()
    setIsPlaying(false)
  }

  const resetPlayback = () => {
    audioRef.current?.pause()
    setIsPlaying(false)
    jumpToBeat(firstBeat)
  }

  const handleBpmChange = (value: number) => {
    const nextBpm = Number.isFinite(value)
      ? Math.max(30, Math.min(300, value))
      : 120

    setBpm(nextBpm)
    seekAudioToBeat(
      currentBeatRef.current,
      nextBpm,
      beatZeroOffset,
    )
  }

  const handleBeatZeroOffsetChange = (value: number) => {
    const maximumOffset = musicDuration > 0 ? musicDuration : 3600
    const nextOffset = Number.isFinite(value)
      ? Math.max(0, Math.min(maximumOffset, value))
      : 0

    setBeatZeroOffset(nextOffset)
    seekAudioToBeat(currentBeatRef.current, bpm, nextOffset)
  }

  const handleMusicUpload = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFile = event.target.files?.[0]
    event.target.value = ''

    if (!selectedFile) {
      return
    }

    if (!selectedFile.type.startsWith('audio/')) {
      window.alert('请选择音频文件。')
      return
    }

    audioRef.current?.pause()
    setIsPlaying(false)

    if (musicObjectUrlRef.current) {
      URL.revokeObjectURL(musicObjectUrlRef.current)
    }

    const objectUrl = URL.createObjectURL(selectedFile)
    musicObjectUrlRef.current = objectUrl

    setMusicUrl(objectUrl)
    setMusicFileName(selectedFile.name)
    setMusicDuration(0)
  }

  const removeMusic = () => {
    audioRef.current?.pause()
    setIsPlaying(false)

    if (musicObjectUrlRef.current) {
      URL.revokeObjectURL(musicObjectUrlRef.current)
      musicObjectUrlRef.current = null
    }

    setMusicUrl('')
    setMusicFileName('')
    setMusicDuration(0)
    setBeatZeroOffset(0)
  }

  const handleMusicMetadataLoaded = () => {
    const audio = audioRef.current

    if (!audio || !Number.isFinite(audio.duration)) {
      return
    }

    setMusicDuration(audio.duration)
    seekAudioToBeat(currentBeatRef.current)
  }

  const handleMusicEnded = () => {
    const audio = audioRef.current

    if (!audio) {
      setIsPlaying(false)
      return
    }

    const endedBeat = Math.min(
      lastBeat,
      audioTimeToBeat(audio.duration),
    )

    currentBeatRef.current = endedBeat
    setCurrentBeat(endedBeat)
    setDancers((previousDancers) =>
      moveDancersToBeat(
        previousDancers,
        endedBeat,
        sortedKeyframes,
      ),
    )
    updateBeatLabels(endedBeat)
    setIsPlaying(false)
  }

  const updateDancerPosition = (
    id: number,
    x: number,
    y: number,
  ) => {
    const position = snapAndLimitPosition(x, y)

    setDancers((previousDancers) =>
      previousDancers.map((dancer) =>
        dancer.id === id
          ? {
              ...dancer,
              x: position.x,
              y: position.y,
            }
          : dancer,
      ),
    )

    setHasUnsavedChanges(true)
  }

  const addDancer = () => {
    const trimmedName = newDancerName.trim()

    if (trimmedName === '') {
      window.alert('请先输入舞者姓名。')
      return
    }

    const newId =
      dancers.length === 0
        ? 1
        : Math.max(...dancers.map((dancer) => dancer.id)) + 1

    const positionIndex = dancers.length
    const column =
      positionIndex % (GRID_COLUMNS * 2 - 1)
    const row = Math.floor(
      positionIndex / (GRID_COLUMNS * 2 - 1),
    )

    const defaultPosition = snapAndLimitPosition(
      SNAP_SIZE + column * SNAP_SIZE,
      SNAP_SIZE +
        (row % (GRID_ROWS * 2 - 1)) * SNAP_SIZE,
    )

    const newDancer: Dancer = {
      id: newId,
      name: trimmedName,
      x: defaultPosition.x,
      y: defaultPosition.y,
      color: dancerColors[dancers.length % dancerColors.length],
    }

    setDancers((previousDancers) => [
      ...previousDancers,
      newDancer,
    ])

    setKeyframes((previousKeyframes) =>
      previousKeyframes.map((keyframe) => ({
        ...keyframe,
        positions: {
          ...keyframe.positions,
          [newId]: { ...defaultPosition },
        },
      })),
    )

    setNewDancerName('')
    setHasUnsavedChanges(true)
  }

  const startEditingDancerName = (dancer: Dancer) => {
    if (isPlaying) {
      return
    }

    setEditingDancerId(dancer.id)
    setEditingDancerName(dancer.name)
  }

  const cancelEditingDancerName = () => {
    setEditingDancerId(null)
    setEditingDancerName('')
  }

  const saveEditedDancerName = () => {
    if (editingDancerId === null) {
      return
    }

    const trimmedName = editingDancerName.trim()

    if (trimmedName === '') {
      window.alert('舞者姓名不能为空。')
      return
    }

    const hasSameName = dancers.some(
      (dancer) =>
        dancer.id !== editingDancerId &&
        dancer.name === trimmedName,
    )

    if (hasSameName) {
      window.alert('已经存在同名舞者。')
      return
    }

    setDancers((previousDancers) =>
      previousDancers.map((dancer) =>
        dancer.id === editingDancerId
          ? {
              ...dancer,
              name: trimmedName,
            }
          : dancer,
      ),
    )

    setEditingDancerId(null)
    setEditingDancerName('')
  }

  const deleteDancer = (id: number, name: string) => {
    const shouldDelete = window.confirm(
      `确定要删除舞者“${name}”吗？`,
    )

    if (!shouldDelete) {
      return
    }

    setDancers((previousDancers) =>
      previousDancers.filter((dancer) => dancer.id !== id),
    )

    setKeyframes((previousKeyframes) =>
      previousKeyframes.map((keyframe) => {
        const nextPositions = { ...keyframe.positions }
        delete nextPositions[id]

        return {
          ...keyframe,
          positions: nextPositions,
        }
      }),
    )

    if (editingDancerId === id) {
      cancelEditingDancerName()
    }

    setHasUnsavedChanges(true)
  }

  const saveCurrentFormation = () => {
    const safeBeat =
      Math.round(Math.max(0, currentBeat) * 2) / 2

    currentBeatRef.current = safeBeat
    setCurrentBeat(safeBeat)
    seekAudioToBeat(safeBeat)

    const name =
      formationName.trim() || `第 ${safeBeat} 拍站位`
    const positions = createPositionsFromDancers(dancers)
    const existingKeyframe = keyframes.find(
      (keyframe) =>
        Math.abs(keyframe.beat - safeBeat) < 0.001,
    )

    if (existingKeyframe) {
      setKeyframes((previousKeyframes) =>
        previousKeyframes
          .map((keyframe) =>
            keyframe.id === existingKeyframe.id
              ? {
                  ...keyframe,
                  name,
                  beat: safeBeat,
                  positions,
                }
              : keyframe,
          )
          .sort(
            (first, second) => first.beat - second.beat,
          ),
      )

      setSelectedKeyframeId(existingKeyframe.id)
    } else {
      const newKeyframe: FormationKeyframe = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        name,
        beat: safeBeat,
        positions,
      }

      setKeyframes((previousKeyframes) =>
        [...previousKeyframes, newKeyframe].sort(
          (first, second) => first.beat - second.beat,
        ),
      )

      setSelectedKeyframeId(newKeyframe.id)
    }

    setFormationName(name)
    setHasUnsavedChanges(false)
  }

  const loadFormation = (keyframe: FormationKeyframe) => {
    if (hasUnsavedChanges) {
      const shouldContinue = window.confirm(
        '当前站位尚未保存为关键帧。切换后修改会丢失，是否继续？',
      )

      if (!shouldContinue) {
        return
      }
    }

    audioRef.current?.pause()
    setIsPlaying(false)
    jumpToBeat(keyframe.beat)
    setFormationName(keyframe.name)
    setSelectedKeyframeId(keyframe.id)
    setHasUnsavedChanges(false)
  }

  const restoreSelectedFormation = () => {
    const selectedKeyframe = keyframes.find(
      (keyframe) => keyframe.id === selectedKeyframeId,
    )

    if (!selectedKeyframe) {
      window.alert('请先选择一个已保存的站位。')
      return
    }

    loadFormation(selectedKeyframe)
  }

  const deleteKeyframe = (
    keyframeId: number,
    keyframeName: string,
  ) => {
    const shouldDelete = window.confirm(
      `确定要删除站位“${keyframeName}”吗？`,
    )

    if (!shouldDelete) {
      return
    }

    audioRef.current?.pause()
    setIsPlaying(false)
    setKeyframes((previousKeyframes) =>
      previousKeyframes.filter(
        (keyframe) => keyframe.id !== keyframeId,
      ),
    )

    if (selectedKeyframeId === keyframeId) {
      setSelectedKeyframeId(null)
    }
  }

  const exportProject = () => {
    const snapshot: ProjectSnapshot = {
      version: 2,
      projectName,
      dancers,
      keyframes,
      bpm,
      currentBeat,
      formationName,
      selectedKeyframeId,
      showRoutes,
      musicFileName,
      beatZeroOffset,
    }

    const fileBlob = new Blob(
      [JSON.stringify(snapshot, null, 2)],
      { type: 'application/json' },
    )
    const downloadUrl = URL.createObjectURL(fileBlob)
    const downloadLink = document.createElement('a')
    const safeProjectName =
      projectName
        .trim()
        .replace(/[\\/:*?"<>|]/g, '_') || 'dance-project'

    downloadLink.href = downloadUrl
    downloadLink.download = `${safeProjectName}.json`
    document.body.appendChild(downloadLink)
    downloadLink.click()
    downloadLink.remove()
    URL.revokeObjectURL(downloadUrl)
  }

  const importProject = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFile = event.target.files?.[0]
    event.target.value = ''

    if (!selectedFile) {
      return
    }

    const fileReader = new FileReader()

    fileReader.onload = () => {
      try {
        const importedProject = JSON.parse(
          String(fileReader.result),
        ) as ProjectSnapshot

        if (
          !Array.isArray(importedProject.dancers) ||
          !Array.isArray(importedProject.keyframes)
        ) {
          throw new Error('项目文件格式错误')
        }

        const importedBeat = Number.isFinite(
          importedProject.currentBeat,
        )
          ? Math.max(0, importedProject.currentBeat)
          : 0

        removeMusic()
        setProjectName(
          importedProject.projectName || '导入的舞蹈项目',
        )
        setDancers(importedProject.dancers)
        setKeyframes(importedProject.keyframes)
        setBpm(
          Number.isFinite(importedProject.bpm)
            ? importedProject.bpm
            : 120,
        )
        setCurrentBeat(importedBeat)
        setFormationName(
          importedProject.formationName || '当前站位',
        )
        setSelectedKeyframeId(
          importedProject.selectedKeyframeId ?? null,
        )
        setShowRoutes(importedProject.showRoutes ?? true)
        setMusicFileName(importedProject.musicFileName ?? '')
        setBeatZeroOffset(
          importedProject.beatZeroOffset ?? 0,
        )

        currentBeatRef.current = importedBeat
        setHasUnsavedChanges(false)
        window.alert(
          '项目导入成功。音乐文件不会包含在 JSON 中，请重新上传同一首音乐。',
        )
      } catch (error) {
        console.error('导入项目失败：', error)
        window.alert(
          '无法导入该文件。请确认它是本应用导出的 JSON 项目文件。',
        )
      }
    }

    fileReader.onerror = () => {
      window.alert('文件读取失败。')
    }

    fileReader.readAsText(selectedFile)
  }

  const createNewProject = () => {
    const shouldCreate = window.confirm(
      '确定要新建项目吗？当前项目将被重置，建议先导出备份。',
    )

    if (!shouldCreate) {
      return
    }

    removeMusic()
    setProjectName('未命名舞蹈')
    setDancers(cloneInitialDancers())
    setKeyframes(cloneInitialKeyframes())
    setBpm(120)
    setCurrentBeat(0)
    setFormationName('初始站位')
    setSelectedKeyframeId(1)
    setShowRoutes(true)
    setHasUnsavedChanges(false)
    currentBeatRef.current = 0
  }

  return (
    <div className="app-shell">
      <audio
        ref={audioRef}
        src={musicUrl || undefined}
        preload="metadata"
        onLoadedMetadata={handleMusicMetadataLoaded}
        onEnded={handleMusicEnded}
        hidden
      />

      <header className="app-header">
        <div className="project-title-area">
          <input
            className="project-title-input"
            type="text"
            value={projectName}
            placeholder="输入项目名称"
            onChange={(event) => {
              setProjectName(event.target.value)
            }}
          />
          <p>舞蹈站位、运动路线与关键帧编辑器</p>
        </div>

        <div className="header-actions">
          <label className="button button-secondary file-button">
            导入项目
            <input
              type="file"
              accept=".json,application/json"
              onChange={importProject}
            />
          </label>

          <button
            type="button"
            className="button button-secondary"
            onClick={exportProject}
          >
            导出项目
          </button>

          <button
            type="button"
            className="button button-danger"
            onClick={createNewProject}
          >
            新建项目
          </button>

          <div
            className={
              hasUnsavedChanges
                ? 'status-pill status-unsaved'
                : 'status-pill status-saved'
            }
          >
            {hasUnsavedChanges
              ? '当前站位未存为关键帧'
              : '已自动保存'}
          </div>
        </div>
      </header>

      <section className="panel music-panel">
        <div className="music-panel-heading">
          <div>
            <h2>音乐与节拍同步</h2>
            <p>
              BPM 用于把音乐秒数换算成拍数；“第 0 拍时间”用于跳过前奏。
            </p>
          </div>

          <div className="music-file-actions">
            <label className="button button-primary file-button">
              ♫ 上传音乐
              <input
                type="file"
                accept="audio/*"
                onChange={handleMusicUpload}
              />
            </label>

            {musicUrl && (
              <button
                type="button"
                className="button button-danger"
                onClick={removeMusic}
              >
                移除音乐
              </button>
            )}
          </div>
        </div>

        <div className="music-settings-row">
          <div className="music-file-summary">
            <strong>
              {musicUrl
                ? musicFileName
                : musicFileName
                  ? `上次使用：${musicFileName}`
                  : '尚未上传音乐'}
            </strong>
            <span>
              {musicUrl
                ? `${formatTime(currentMusicTime)} / ${formatTime(
                    musicDuration,
                  )}`
                : musicFileName
                  ? '刷新或导入项目后，需要重新上传该音乐文件'
                  : '支持浏览器可播放的音频格式'}
            </span>
          </div>

          <label className="field music-offset-field">
            <span>第 0 拍在音乐中的时间（秒）</span>
            <input
              type="number"
              min="0"
              step="0.1"
              value={beatZeroOffset}
              disabled={isPlaying}
              onChange={(event) => {
                handleBeatZeroOffsetChange(
                  Number(event.target.value),
                )
              }}
            />
          </label>

          <div className="music-sync-status">
            <span>当前同步点</span>
            <strong>
              第 {formatBeat(currentBeat)} 拍 ·{' '}
              {formatTime(currentMusicTime)}
            </strong>
          </div>
        </div>

        <div className="music-storage-note">
          音乐文件本身不会写入浏览器存档或导出的 JSON；项目会保存文件名、BPM 和同步偏移。
        </div>
      </section>

      <section className="panel playback-panel">
        <div className="playback-controls">
          <label className="field compact-field">
            <span>BPM</span>
            <input
              type="number"
              min="30"
              max="300"
              value={bpm}
              disabled={isPlaying}
              onChange={(event) => {
                handleBpmChange(Number(event.target.value))
              }}
            />
          </label>

          <label className="field compact-field">
            <span>当前拍数</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={formatBeat(currentBeat)}
              disabled={isPlaying}
              onChange={(event) => {
                const value = Number(event.target.value)
                if (Number.isFinite(value)) {
                  jumpToBeat(value)
                }
              }}
            />
          </label>

          {!isPlaying ? (
            <button
              type="button"
              className="button button-primary"
              onClick={startPlayback}
            >
              ▶ 播放
            </button>
          ) : (
            <button
              type="button"
              className="button button-warning"
              onClick={pausePlayback}
            >
              ⏸ 暂停
            </button>
          )}

          <button
            type="button"
            className="button button-secondary"
            onClick={resetPlayback}
          >
            ↺ 回到开始
          </button>

          <div className="current-beat">
            第 {formatBeat(currentBeat)} 拍
          </div>
        </div>

        <div className="progress-row">
          <span>0</span>
          <input
            type="range"
            min="0"
            max={timelineMaximum}
            step="0.05"
            value={currentBeat}
            disabled={isPlaying}
            onChange={(event) => {
              jumpToBeat(Number(event.target.value))
            }}
          />
          <span>{formatBeat(timelineMaximum)}</span>
        </div>
      </section>

      <div className="workspace-grid">
        <aside className="panel sidebar left-sidebar">
          <div className="panel-heading">
            <div>
              <h2>舞者</h2>
              <p>共 {dancers.length} 人</p>
            </div>
          </div>

          <div className="add-dancer-form">
            <input
              type="text"
              value={newDancerName}
              disabled={isPlaying}
              placeholder="输入舞者姓名"
              onChange={(event) => {
                setNewDancerName(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  addDancer()
                }
              }}
            />

            <button
              type="button"
              className="button button-primary full-width"
              disabled={isPlaying}
              onClick={addDancer}
            >
              ＋ 添加舞者
            </button>
          </div>

          <div className="dancer-list">
            {dancers.length === 0 ? (
              <div className="empty-message">暂无舞者</div>
            ) : (
              dancers.map((dancer) => (
                <div className="dancer-card" key={dancer.id}>
                  <div
                    className="dancer-color"
                    style={{ backgroundColor: dancer.color }}
                  />

                  <div className="dancer-information">
                    {editingDancerId === dancer.id ? (
                      <input
                        className="rename-input"
                        type="text"
                        value={editingDancerName}
                        autoFocus
                        disabled={isPlaying}
                        onChange={(event) => {
                          setEditingDancerName(event.target.value)
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            saveEditedDancerName()
                          }

                          if (event.key === 'Escape') {
                            cancelEditingDancerName()
                          }
                        }}
                      />
                    ) : (
                      <>
                        <strong
                          title="双击修改姓名"
                          onDoubleClick={() => {
                            startEditingDancerName(dancer)
                          }}
                        >
                          {dancer.name}
                        </strong>
                        <span>
                          X {(dancer.x / CELL_SIZE).toFixed(1)}，Y{' '}
                          {(dancer.y / CELL_SIZE).toFixed(1)}
                        </span>
                      </>
                    )}
                  </div>

                  {editingDancerId === dancer.id ? (
                    <>
                      <button
                        type="button"
                        className="icon-button save-button"
                        disabled={isPlaying}
                        title="保存姓名"
                        onClick={saveEditedDancerName}
                      >
                        ✓
                      </button>

                      <button
                        type="button"
                        className="icon-button cancel-button"
                        title="取消修改"
                        onClick={cancelEditingDancerName}
                      >
                        ×
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="icon-button edit-button"
                        disabled={isPlaying}
                        title="修改姓名"
                        onClick={() => {
                          startEditingDancerName(dancer)
                        }}
                      >
                        ✎
                      </button>

                      <button
                        type="button"
                        className="icon-button delete-button"
                        disabled={isPlaying}
                        title="删除舞者"
                        onClick={() => {
                          deleteDancer(dancer.id, dancer.name)
                        }}
                      >
                        ×
                      </button>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </aside>

        <main className="panel stage-panel">
          <div className="stage-header">
            <div>
              <h2>舞台</h2>
              <p>14 × 10 网格，吸附精度 0.5 格</p>
            </div>

            <label className="toggle-label">
              <input
                type="checkbox"
                checked={showRoutes}
                onChange={(event) => {
                  setShowRoutes(event.target.checked)
                }}
              />
              显示路线
            </label>
          </div>

          <div className="stage-scroll">
            <Stage width={STAGE_WIDTH} height={STAGE_HEIGHT}>
              <Layer>
                <Rect
                  x={0}
                  y={0}
                  width={STAGE_WIDTH}
                  height={STAGE_HEIGHT}
                  fill="#fffdf7"
                  stroke="#334155"
                  strokeWidth={3}
                />

                {Array.from(
                  { length: GRID_COLUMNS * 2 + 1 },
                  (_, index) => {
                    const isWholeGrid = index % 2 === 0
                    const isCenterLine = index === GRID_COLUMNS

                    return (
                      <Line
                        key={`vertical-${index}`}
                        points={[
                          index * SNAP_SIZE,
                          0,
                          index * SNAP_SIZE,
                          STAGE_HEIGHT,
                        ]}
                        stroke={
                          isCenterLine
                            ? '#475569'
                            : isWholeGrid
                              ? '#cbd5e1'
                              : '#e2e8f0'
                        }
                        strokeWidth={
                          isCenterLine
                            ? 2
                            : isWholeGrid
                              ? 1
                              : 0.8
                        }
                        dash={isWholeGrid ? [] : [4, 4]}
                        listening={false}
                      />
                    )
                  },
                )}

                {Array.from(
                  { length: GRID_ROWS * 2 + 1 },
                  (_, index) => {
                    const isWholeGrid = index % 2 === 0
                    const isCenterLine = index === GRID_ROWS

                    return (
                      <Line
                        key={`horizontal-${index}`}
                        points={[
                          0,
                          index * SNAP_SIZE,
                          STAGE_WIDTH,
                          index * SNAP_SIZE,
                        ]}
                        stroke={
                          isCenterLine
                            ? '#475569'
                            : isWholeGrid
                              ? '#cbd5e1'
                              : '#e2e8f0'
                        }
                        strokeWidth={
                          isCenterLine
                            ? 2
                            : isWholeGrid
                              ? 1
                              : 0.8
                        }
                        dash={isWholeGrid ? [] : [4, 4]}
                        listening={false}
                      />
                    )
                  },
                )}

                {showRoutes &&
                  dancers.map((dancer) => {
                    const routePositions = sortedKeyframes
                      .map(
                        (keyframe) =>
                          keyframe.positions[dancer.id],
                      )
                      .filter(
                        (
                          position,
                        ): position is Position => Boolean(position),
                      )

                    if (routePositions.length < 2) {
                      return null
                    }

                    const routePoints = routePositions.flatMap(
                      (position) => [position.x, position.y],
                    )

                    return (
                      <Group
                        key={`route-${dancer.id}`}
                        listening={false}
                      >
                        <Line
                          points={routePoints}
                          stroke={dancer.color}
                          strokeWidth={3}
                          opacity={0.48}
                          dash={[10, 8]}
                          lineCap="round"
                          lineJoin="round"
                        />

                        {routePositions.map((position, index) => (
                          <Circle
                            key={`${dancer.id}-${index}`}
                            x={position.x}
                            y={position.y}
                            radius={5}
                            fill={dancer.color}
                            stroke="white"
                            strokeWidth={1}
                          />
                        ))}
                      </Group>
                    )
                  })}

                <Text
                  x={12}
                  y={10}
                  text="舞台后方"
                  fontSize={16}
                  fill="#64748b"
                  listening={false}
                />

                <Text
                  x={12}
                  y={STAGE_HEIGHT - 28}
                  text="观众方向"
                  fontSize={16}
                  fill="#64748b"
                  listening={false}
                />

                {dancers.map((dancer) => (
                  <Group
                    key={dancer.id}
                    x={dancer.x}
                    y={dancer.y}
                    draggable={!isPlaying}
                    dragBoundFunc={(position) =>
                      snapAndLimitPosition(position.x, position.y)
                    }
                    onDragEnd={(event) => {
                      const position = snapAndLimitPosition(
                        event.target.x(),
                        event.target.y(),
                      )

                      event.target.position(position)
                      updateDancerPosition(
                        dancer.id,
                        position.x,
                        position.y,
                      )
                    }}
                  >
                    <Circle
                      radius={DANCER_RADIUS}
                      fill={dancer.color}
                      stroke="white"
                      strokeWidth={2}
                      shadowColor="black"
                      shadowBlur={8}
                      shadowOpacity={0.22}
                    />

                    <Text
                      x={-DANCER_RADIUS}
                      y={-8}
                      width={DANCER_RADIUS * 2}
                      text={dancer.name}
                      align="center"
                      fontSize={13}
                      fontStyle="bold"
                      fill="white"
                      wrap="none"
                      ellipsis
                      listening={false}
                    />
                  </Group>
                ))}
              </Layer>
            </Stage>
          </div>
        </main>

        <aside className="panel sidebar right-sidebar">
          <div className="panel-heading">
            <div>
              <h2>当前站位</h2>
              <p>第 {formatBeat(currentBeat)} 拍</p>
            </div>
          </div>

          <label className="field">
            <span>站位名称</span>
            <input
              type="text"
              value={formationName}
              disabled={isPlaying}
              placeholder="输入站位名称"
              onChange={(event) => {
                setFormationName(event.target.value)
                setHasUnsavedChanges(true)
              }}
            />
          </label>

          <button
            type="button"
            className="button button-success full-width"
            disabled={isPlaying}
            onClick={saveCurrentFormation}
          >
            保存当前站位
          </button>

          <button
            type="button"
            className="button button-secondary full-width"
            disabled={isPlaying}
            onClick={restoreSelectedFormation}
          >
            恢复已保存站位
          </button>

          <div className="right-panel-divider" />

          <div className="information-box">
            <strong>音乐同步方法</strong>
            <p>1. 上传音乐并填写歌曲 BPM。</p>
            <p>
              2. 如果歌曲有前奏，把“第 0 拍时间”设为第一拍出现的秒数。
            </p>
            <p>3. 点击播放后，音乐时间会驱动舞者位置。</p>
          </div>
        </aside>
      </div>

      <section className="panel timeline-panel">
        <div className="timeline-header">
          <div>
            <h2>站位时间轴</h2>
            <p>共 {sortedKeyframes.length} 个关键帧</p>
          </div>
        </div>

        {sortedKeyframes.length === 0 ? (
          <div className="empty-message">尚未保存任何站位</div>
        ) : (
          <div className="timeline-track">
            {sortedKeyframes.map((keyframe, index) => {
              const isSelected =
                selectedKeyframeId === keyframe.id

              return (
                <div
                  className="timeline-item-wrapper"
                  key={keyframe.id}
                >
                  <div
                    className={
                      isSelected
                        ? 'keyframe-card keyframe-card-selected'
                        : 'keyframe-card'
                    }
                    onClick={() => {
                      if (!isPlaying) {
                        loadFormation(keyframe)
                      }
                    }}
                  >
                    <div className="keyframe-beat">
                      第 {keyframe.beat} 拍
                    </div>
                    <strong>{keyframe.name}</strong>
                    <button
                      type="button"
                      disabled={isPlaying}
                      onClick={(event) => {
                        event.stopPropagation()
                        deleteKeyframe(
                          keyframe.id,
                          keyframe.name,
                        )
                      }}
                    >
                      删除
                    </button>
                  </div>

                  {index < sortedKeyframes.length - 1 && (
                    <div className="timeline-arrow">
                      <span />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}

export default App