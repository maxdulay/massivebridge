{
  description = "Discord-Matrix audio bridge";

  inputs = {
    nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.zst";
  };

  outputs =
    { self, nixpkgs }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      massivebridgePkg = pkgs.callPackage ./package.nix { };
    in
    {
      packages.x86_64-linux = {
        default = massivebridgePkg;
      };
      devShells.x86_64-linux.default = pkgs.mkShell {
        buildInputs = with pkgs; [
          typescript
          tsx
          nodejs
        ];
      };

      nixosModules.default =
        {
          config,
          lib,
          pkgs,
          ...
        }:
        let
          cfg = config.services.massivebridge;
        in
        {
          options.services.massivebridge = {
            enable = lib.mkEnableOption "massivebridge service";

            environmentFile = lib.mkOption {
              type = lib.types.nullOr lib.types.path;
              default = null;
              example = "/run/secrets/massivebridge.env";
              description = "Path to a dotenv-style file containing secrets (e.g. API keys).";
            };

            package = lib.mkOption {
              type = lib.types.package;
              default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
              description = "The massivebridge package to run.";
            };

          };
          config = lib.mkIf cfg.enable {
            systemd.services.massivebridge = {
              description = "Discord-Matrix voice bridge";
              wantedBy = [ "multi-user.target" ];
              after = [ "network.target" ];

              serviceConfig = {
                ExecStart = lib.getExe cfg.package;
                EnvironmentFile = lib.mkIf (cfg.environmentFile != null) cfg.environmentFile;
                Restart = "on-failure";
                RestartSec = "5s";

                # Dynamic, unprivileged system user and basic hardening
                DynamicUser = true;
                NoNewPrivileges = true;
                ProtectSystem = "strict";
                ProtectHome = true;
                PrivateTmp = true;
              };
            };
          };
        };
    };

}
