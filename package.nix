{
  lib,
  buildNpmPackage,
  importNpmLock,
  nodejs,
  typescript,
}:

buildNpmPackage (finalAttrs: {
  pname = "massivebridge";
  version = "0.1.0";

  src = lib.cleanSource ./.;

  npmDepsHash = "sha256-cvXs8HuRcm7XScPr7MTpsUU5nmykFRx33Gr2Gs71Cqg=";

  nativeBuildInputs = [
    typescript
    nodejs
  ];

  installPhase = ''
    runHook preInstall

    mkdir -p $out/lib/${finalAttrs.pname} $out/bin

    # Copy compiled output (e.g. dist/ or build/) and production dependencies if needed
    cp -r build/* "$out/lib/${finalAttrs.pname}/"
    cp -r node_modules "$out/lib/"

    mkdir -p "$out/bin"
    cat <<'EOF' > "$out/bin/${finalAttrs.pname}"
    #!${lib.getExe nodejs}
    import '${placeholder "out"}/lib/${finalAttrs.pname}/bridge.js';
    EOF
    chmod +x "$out/bin/${finalAttrs.pname}"
  '';

  meta = {
    description = "Discord-Matrix audio bridge";
    license = lib.licenses.mit;
    mainProgram = "massivebridge";
  };
})
