// 仅测纯逻辑层（stores/upload/parse/api），不依赖 RN 运行时；组件层以 Web 预览走查取证
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          moduleResolution: 'node',
          target: 'ES2022',
          esModuleInterop: true,
          strict: true,
          resolveJsonModule: true,
        },
      },
    ],
  },
};
