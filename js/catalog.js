// 기본 종목과 운동 구성. 이 파일은 웹에 공개되므로 개인 기록을 넣지 않는다.
export const TYPES = {
  barbell: '바벨 (봉 제외 원판 합)',
  machine: '머신 (표시 무게)',
  dumbbell2: '덤벨 양손 (한 개 무게)',
  unilateral: '한쪽씩 (한쪽 무게)',
  bodyweight: '맨몸 (추가 무게)',
  assist: '어시스트 (보조 무게)',
};

export const MUSCLES = ['등', '가슴', '어깨', '이두', '삼두', '허벅지 앞', '허벅지 뒤·엉덩이', '종아리', '복근'];

const ex = (id, name, type, muscle, low = 8, high = 12, step = 2.5) =>
  ({ id, name, type, muscle, bar: type === 'barbell' ? 20 : 0, low, high, step });

export const defaultExercises = () => [
  ex('deadlift', '데드리프트', 'barbell', '허벅지 뒤·엉덩이', 5, 8, 5),
  ex('pullup', '풀업', 'bodyweight', '등'),
  ex('assistpullup', '어시풀업', 'assist', '등', 8, 12, 5),
  ex('latpull', '랫풀다운', 'machine', '등'),
  ex('onearmrow', '원암덤벨로우', 'unilateral', '등'),
  ex('lowrow', '로우로우', 'machine', '등'),
  ex('curl', '바이셉스 컬', 'machine', '이두', 8, 12, 4),
  ex('bench', '벤치프레스', 'barbell', '가슴', 5, 8),
  ex('inclinedb', '인클라인 덤벨프레스', 'dumbbell2', '가슴'),
  ex('chestpress', '체스트프레스', 'machine', '가슴'),
  ex('ohp', '앉아서 오버헤드프레스', 'barbell', '어깨', 5, 8),
  ex('lateral', '한쪽씩 사이드 레이즈', 'unilateral', '어깨', 12, 20),
  ex('reardelt', '후면 어깨', 'machine', '어깨', 8, 12, 7),
  ex('triceps', '삼두', 'machine', '삼두', 8, 12, 5),
  ex('squat', '스쿼트', 'barbell', '허벅지 앞', 5, 8, 5),
  ex('legpress', '레그프레스', 'machine', '허벅지 앞', 8, 12, 5),
  ex('legext', '레그익스텐션', 'machine', '허벅지 앞', 8, 12, 5),
  ex('legcurl', '레그컬', 'machine', '허벅지 뒤·엉덩이', 8, 12, 5),
  ex('calf', '카프레이즈', 'machine', '종아리', 10, 15, 5),
  ex('crunch', '크런치', 'bodyweight', '복근', 10, 15),
];

const items = (...pairs) => pairs.map(([exId, sets]) => ({ ex: exId, sets }));

export const defaultRoutines = () => [
  { id: 'A', name: '상체 A', items: items(['deadlift', 4], ['assistpullup', 2], ['latpull', 3], ['onearmrow', 3], ['curl', 4]) },
  { id: 'B', name: '상체 B', items: items(['bench', 4], ['inclinedb', 3], ['ohp', 2], ['lateral', 3], ['triceps', 4]) },
  { id: 'L', name: '하체', items: items(['squat', 4], ['legext', 3], ['legcurl', 4], ['calf', 3], ['crunch', 3]) },
  { id: 'C', name: '상체 C', items: items(['lowrow', 4], ['chestpress', 4], ['legpress', 3], ['reardelt', 3], ['curl', 3], ['triceps', 2]) },
];
